import type { ReactNode } from "react";

export type CodeSample = { file: string; language: "ts" | "glsl"; code: string };

const keywords = {
  ts: "import|from|export|const|let|type|async|await|function|return|if|else|new|typeof|satisfies",
  glsl: "float|vec2|vec3|vec4|uniform|in|out|void|return|if|else|const",
};

function highlight({ code, language }: CodeSample) {
  const pattern = new RegExp(
    [
      "(\\/\\*[\\s\\S]*?\\*\\/|\\/\\/[^\\n]*)", // comment
      "(\"[^\"\\n]*\"|`[^`]*`)", // string
      `\\b(${keywords[language]})\\b`, // keyword
      "\\b(\\d+(?:\\.\\d+)?)\\b", // number
      "\\b([A-Za-z_]\\w*)(?=\\()", // call
    ].join("|"),
    "g"
  );
  const kinds = ["comment", "string", "keyword", "number", "call"];
  const output: ReactNode[] = [];
  let index = 0;
  for (const match of code.matchAll(pattern)) {
    output.push(code.slice(index, match.index));
    const kind = kinds[match.slice(1).findIndex((group) => group !== undefined)];
    output.push(<span key={match.index} className={`tok-${kind}`}>{match[0]}</span>);
    index = match.index + match[0].length;
  }
  output.push(code.slice(index));
  return output;
}

export default function CodeBlock({ sample }: { sample: CodeSample }) {
  return (
    <figure className="code-block">
      <figcaption>
        <span>{sample.file}</span>
        <span>{sample.language === "ts" ? "TypeScript" : "GLSL"}</span>
      </figcaption>
      <pre tabIndex={0} aria-label={`${sample.file} source`}><code>{highlight(sample)}</code></pre>
    </figure>
  );
}
