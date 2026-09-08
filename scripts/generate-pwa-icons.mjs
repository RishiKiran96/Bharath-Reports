import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const mark = readFileSync(new URL("../public/bharath-reports-mark.png", import.meta.url)).toString("base64");
const dataUri = `data:image/png;base64,${mark}`;

const icon = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <!-- Bharath Reports PWA icon (any-purpose). Official brand mark on the warm-white background. -->
  <rect width="512" height="512" fill="#FAF8FA"/>
  <image href="${dataUri}" x="101" y="66" width="310" height="380" preserveAspectRatio="xMidYMid meet"/>
</svg>
`;

const maskable = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <!-- Bharath Reports maskable PWA icon. Full canvas covered for any clip shape;
       official mark stays within the central 80% safe zone (radius 40%). -->
  <rect width="512" height="512" fill="#8E767C"/>
  <circle cx="256" cy="256" r="205" fill="#FAF8FA"/>
  <image href="${dataUri}" x="128" y="94" width="256" height="314" preserveAspectRatio="xMidYMid meet"/>
</svg>
`;

const iconPath = new URL("../public/icons/icon.svg", import.meta.url);
const maskablePath = new URL("../public/icons/maskable-icon.svg", import.meta.url);
writeFileSync(iconPath, icon);
writeFileSync(maskablePath, maskable);

// PNG variants are required for reliable iOS/launcher icon rendering. They
// are rendered from the same self-contained SVG source, so the official mark
// remains proportionate and no medical/app data enters the generated assets.
await Promise.all([
  sharp(Buffer.from(icon)).resize(192, 192).png().toFile(fileURLToPath(new URL("../public/icons/icon-192.png", import.meta.url))),
  sharp(Buffer.from(icon)).resize(512, 512).png().toFile(fileURLToPath(new URL("../public/icons/icon-512.png", import.meta.url))),
  sharp(Buffer.from(maskable)).resize(512, 512).png().toFile(fileURLToPath(new URL("../public/icons/maskable-512.png", import.meta.url))),
  sharp(Buffer.from(icon)).resize(180, 180).png().toFile(fileURLToPath(new URL("../public/icons/apple-touch-icon.png", import.meta.url))),
]);
console.log("wrote self-contained SVG and PNG PWA icons");