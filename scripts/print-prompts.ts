/** Imprime os prompts exatos que o app mandaria para a IA (usado para testar no site da fal). */
import { buildPrompt } from "../lib/prompt";
import { getStyle } from "../lib/styles";
import { TEMPLATES, type TemplatePiece } from "../lib/templates";
import { cases } from "./test-cases";



for (const [name, type, styleId, subject, key] of cases) {
  const t = TEMPLATES[type];
  const piece: TemplatePiece = t.pieces.find((p) => p.key === key) ?? t.pieces[0];
  console.log(`### ${name}\n\n\`\`\`\n${buildPrompt({ template: t, piece, style: getStyle(styleId), subject, hasReference: false })}\n\`\`\`\n`);
}
