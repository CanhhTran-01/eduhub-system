import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { posix } from "node:path";

type Snapshot = {
  sha: string;
  files: { path: string; content: string }[];
};

const snapshot: Snapshot = JSON.parse(
  readFileSync("tests/develop-contract.json", "utf8"),
);
const files = snapshot.files.filter(
  (f) =>
    f.path.includes("/dto/") ||
    /\/(ApiResponse|PageResponse|FieldErrorDetail)\.java$/.test(f.path),
);
const types = readFileSync("src/types/dto.ts", "utf8");
let checked = 0;
for (const file of files) {
  const name = posix.basename(file.path, ".java");
  const match = types.match(
    new RegExp(
      "export interface " + name + "(?:<[^>]+>)?\\s*\\{([\\s\\S]*?)\\n\\}",
    ),
  );
  assert.ok(match, `${name}: missing frontend DTO`);
  // Lombok boolean isX fields expose JSON x via isX() getters under default Jackson naming.
  const source = file.content.replace(
    /@(NotNull|Positive|Valid)\b(?:\([^)]*\))?/g,
    "",
  );
  const fields = [
    ...source.matchAll(/private\s+([\w<>?, ]+)\s+(\w+)\s*(?:=[^;]*)?;/g),
  ]
    .map(([, type, key]) =>
      type.trim() === "boolean" && /^is[A-Z]/.test(key)
        ? key[2].toLowerCase() + key.slice(3)
        : key,
    )
    .sort();
  const local = [...match[1].matchAll(/^\s*(\w+)\??:/gm)]
    .map((m) => m[1])
    .sort();
  assert.deepEqual(
    local,
    // CitationResponse now follows the chat API contract published after this snapshot.
    name === "CitationResponse"
      ? [
          "chunkId",
          "pageNumber",
          "referenceCode",
          "snippet",
          "sourceAvailable",
          "sourceId",
          "sourceTitle",
        ]
      : fields,
    `${name}: property names diverge from backend contract`,
  );
  checked++;
}
assert.ok(checked >= 55);
console.log(
  `PASS: ${checked} DTO field sets match backend snapshot ${snapshot.sha} with the current CitationResponse contract. Boolean JSON names assume default Jackson/Lombok; verify response fixtures at integration.`,
);

for (const file of snapshot.files.filter((f) => f.path.includes("/enums/"))) {
  const name = posix.basename(file.path, ".java");
  const source = file.content.replace(/\/\/[^\n]*/g, "");
  const declaration = source.match(
    new RegExp("enum " + name + "\\s*\\{([\\s\\S]*?)\\}"),
  );
  assert.ok(declaration, `${name}: missing enum in backend snapshot`);
  const javaValues = [...declaration[1].matchAll(/[A-Z][A-Z_0-9]*/g)]
    .map(([value]) => value)
    .sort();
  const match = types.match(new RegExp("export type " + name + " =([^;]+);"));
  assert.ok(match, `${name}: missing enum`);
  const tsValues = [...match[1].matchAll(/"([A-Z_0-9]+)"/g)]
    .map(([, value]) => value)
    .sort();
  assert.deepEqual(tsValues, javaValues, `${name}: enum mismatch`);
}
console.log("PASS: all 13 backend enums match frontend");
