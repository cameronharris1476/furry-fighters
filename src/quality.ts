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
    return { name, dpr: 1, bloom: false, bloomStrength: 0, bloomScale: 0.5, vignette: false, exposure: 1 };
  }
  if (name === "high") {
    return { name, dpr: 1.5, bloom: true, bloomStrength: 0.38, bloomScale: 0.7, vignette: true, exposure: 1.08 };
  }
  return { name: "med", dpr: 1.15, bloom: true, bloomStrength: 0.22, bloomScale: 0.45, vignette: true, exposure: 1.04 };
}
