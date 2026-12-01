import "dotenv/config";
import express from "express";
import type { Request, Response } from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: "25mb" }));

interface Point2D {
  x: number;
  y: number;
}

export interface AiSegmentAnalysis {
  subjectBox: {
    ymin: number;
    xmin: number;
    ymax: number;
    xmax: number;
  };
  backgroundType: "solid" | "gradient" | "textured" | "complex";
  hasStrongOutline: boolean;
  dominantBackgroundColors: string[];
  backgroundPoints: Point2D[];
  foregroundPoints: Point2D[];
  summary: string;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("MISSING_GEMINI_API_KEY");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

app.post("/api/ai-segment", async (req: Request, res: Response) => {
  try {
    const { imageBase64, mimeType } = req.body as {
      imageBase64?: string;
      mimeType?: string;
    };

    if (!imageBase64 || typeof imageBase64 !== "string") {
      res.status(400).json({ error: "Thiếu dữ liệu ảnh để phân tích tách nền." });
      return;
    }

    const safeMimeType =
      mimeType && /^image\/(png|jpeg|jpg|webp)$/i.test(mimeType)
        ? mimeType === "image/jpg"
          ? "image/jpeg"
          : mimeType
        : "image/png";

    const ai = getGeminiClient();

    const prompt = `Analyze this 2D character illustration for precise background removal (matting for 2D animation).
Return normalized coordinates on a 0..1000 scale (where x=0 is left, x=1000 is right, y=0 is top, y=1000 is bottom).

Requirements:
1. subjectBox: Tight bounding box [ymin, xmin, ymax, xmax] enclosing the entire foreground 2D character (including hair, cape, weapon, bow, floating accessories, boots).
2. backgroundType: Classify the background as "solid", "gradient", "textured", or "complex".
3. hasStrongOutline: True if the character has distinct dark or colored 2D lineart outlines.
4. dominantBackgroundColors: Up to 5 hex colors (#RRGGBB) representing the main background colors.
5. backgroundPoints: Provide 16-24 coordinates strictly inside the BACKGROUND, including outer margins AND especially any enclosed background gaps (between legs, under arms, between bow/weapon and body, inside hair loops or cape folds).
6. foregroundPoints: Provide 20-28 coordinates strictly inside the FOREGROUND CHARACTER across all parts: head/face, eyes/white highlights, hair, neck, torso, white clothing/scarves if any, left arm, right arm, hands, weapon/prop, cape, legs, boots. Protecting bright/white parts of the character is critical!
7. summary: A concise 1-sentence Vietnamese description of the character and background detected.`;

    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: safeMimeType,
              data: imageBase64,
            },
          },
          { text: prompt },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            subjectBox: {
              type: Type.OBJECT,
              properties: {
                ymin: { type: Type.INTEGER },
                xmin: { type: Type.INTEGER },
                ymax: { type: Type.INTEGER },
                xmax: { type: Type.INTEGER },
              },
              required: ["ymin", "xmin", "ymax", "xmax"],
            },
            backgroundType: {
              type: Type.STRING,
              description: "One of: solid, gradient, textured, complex",
            },
            hasStrongOutline: { type: Type.BOOLEAN },
            dominantBackgroundColors: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            backgroundPoints: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  x: { type: Type.INTEGER },
                  y: { type: Type.INTEGER },
                },
                required: ["x", "y"],
              },
            },
            foregroundPoints: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  x: { type: Type.INTEGER },
                  y: { type: Type.INTEGER },
                },
                required: ["x", "y"],
              },
            },
            summary: { type: Type.STRING },
          },
          required: [
            "subjectBox",
            "backgroundType",
            "hasStrongOutline",
            "dominantBackgroundColors",
            "backgroundPoints",
            "foregroundPoints",
            "summary",
          ],
        },
      },
    });

    const rawText = (response.text ?? "").trim();
    if (!rawText) {
      res.status(502).json({ error: "Mô hình AI không trả về dữ liệu phân tích." });
      return;
    }

    const parsed = JSON.parse(rawText) as AiSegmentAnalysis;
    res.json({ analysis: parsed });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("AI segment error:", message);
    if (message === "MISSING_GEMINI_API_KEY") {
      res.status(500).json({
        error: "Chưa cấu hình GEMINI_API_KEY trong phần Settings > Secrets.",
      });
      return;
    }
    if (message.includes("API_KEY_INVALID") || message.includes("PERMISSION_DENIED")) {
      res.status(403).json({
        error: "API key Gemini không hợp lệ hoặc không có quyền. Hãy kiểm tra Settings > Secrets.",
      });
      return;
    }
    if (message.includes("RESOURCE_EXHAUSTED")) {
      res.status(429).json({
        error: "Đã vượt giới hạn lượt gọi AI tạm thời. Vui lòng thử lại sau giây lát.",
      });
      return;
    }
    res.status(500).json({
      error: "Không thể phân tích tách nền AI lúc này. Bạn vẫn có thể dùng Magic Wand và Cọ Tẩy/Khôi phục.",
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`SpriteCut Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
