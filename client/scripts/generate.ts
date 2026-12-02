// Regenerate the Equinox instruction builders from the Anchor IDL.
// Run after every `anchor build`: bun run generate
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { rootNodeFromAnchor, type AnchorIdl } from "@codama/nodes-from-anchor";
import { renderVisitor } from "@codama/renderers-js";
import { createFromRoot } from "codama";

const root = join(import.meta.dirname, "..");
const idlPath = join(root, "../equinox-core-program/target/idl/equinox_core_program.json");
const idl = JSON.parse(readFileSync(idlPath, "utf8")) as AnchorIdl;

const codama = createFromRoot(rootNodeFromAnchor(idl));
await codama.accept(
  renderVisitor(root, { generatedFolder: "src/generated", syncPackageJson: false, formatCode: false }),
);
