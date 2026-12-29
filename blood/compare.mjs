// Time complete, fresh processes, including model load and WAV output.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const [model, binary = "./tiny-voca"] = process.argv.slice(2);
if (!model) throw Error("Usage: node compare.mjs model.gguf [binary]");
const say = fileURLToPath(new URL("../js/say.mjs", import.meta.url));
const cases = JSON.parse(readFileSync(new URL("../js/test/sentences.json", import.meta.url)));
const dir = mkdtempSync(join(tmpdir(), "tiny-voca-"));
const output = join(dir, "sample.wav");
const median = times => times.sort((a, b) => a - b)[1];
let blood = 0, js = 0, identical = 0, matched = 0, peak = 0, samples = 0;
try {
  for (const [i, { text }] of cases.entries()) {
    for (const voice of ["F2", "M2"]) {
      const args = ["--voice", voice, "--output", output, text];
      const commands = [[binary, "--model", model, ...args], [process.execPath, say, "--file", model, ...args]];
      const times = [[], []], waves = [];
      for (let run = 0; run < 3; run++) {
        for (const k of (run + i + Number(voice === "F2")) % 2 ? [1, 0] : [0, 1]) {
          const [cmd, ...params] = commands[k];
          const start = performance.now();
          execFileSync(cmd, params);
          times[k].push((performance.now() - start) / 1000);
          waves[k] = readFileSync(output);
        }
      }
      const [b, j] = times.map(median);
      const [a, ref] = waves;
      const same = a.equals(ref);
      console.log(i, voice, b.toFixed(3), j.toFixed(3), same ? "identical" : "differs", a.length, ref.length);
      if (a.length !== ref.length) continue;
      for (let at = 44; at < a.length; at += 2) peak = Math.max(peak, Math.abs(a.readInt16LE(at) - ref.readInt16LE(at)));
      matched++;
      if (same) identical++;
      samples += (a.length - 44) / 2;
      blood += b;
      js += j;
    }
  }
  console.log({ cases: cases.length * 2, matched, identical, peak, seconds: samples / 24000, blood, js, speedup: js / blood });
  if (matched !== cases.length * 2 || peak > 1) process.exitCode = 1;
} finally {
  rmSync(dir, { force: true, recursive: true });
}
