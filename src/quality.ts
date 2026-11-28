export type QualityName = "auto" | "low" | "med" | "high";

export interface QualityProfile {
  name: Exclude<QualityName, "auto">;
  dpr: number;
  bloom: boolean;
  bloomStrength: number;
  bloomScale: number;
  vignette: boolean;
  exposure: number;
}

export function resolveQuality(choice: QualityName, touch: boolean): QualityProfile {
  const name = choice === "auto" ? (touch ? "med" : "high") : choice;
  if (name === "low") {
    return { name, dpr: 1, bloom: false, bloomStrength: 0, bloomScale: 0.5, vignette: false, exposure: 0.78 };
  }
  if (name === "high") {
    return { name, dpr: 1.35, bloom: true, bloomStrength: 0.08, bloomScale: 0.5, vignette: true, exposure: 0.8 };
  }
  return { name: "med", dpr: 1.1, bloom: true, bloomStrength: 0.05, bloomScale: 0.4, vignette: true, exposure: 0.78 };
}
