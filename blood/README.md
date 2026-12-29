# Tiny Voca in Blood

A single native executable reads English text and writes a mono 24 kHz WAV.
It uses the same [8 MB GGUF](https://huggingface.co/n4ze3m/tiny-voca/resolve/main/gguf/tiny-voca-js.gguf)
as the JavaScript demo. The model, dictionary and pronunciation tables all
come from that file. Synthesis runs on one CPU thread. No Node, Python or
external phonemizer is needed.

## Build and run

Run these commands in `blood/`. Tested on Linux x86-64 with Blood 0.0.26
and Clang 18. The lockfile pins three pure Blood packages, `gguf`, `regex`
and `audio`. The first build needs access to the packages.

```sh
blood build -o tiny-voca
curl -fL https://huggingface.co/n4ze3m/tiny-voca/resolve/main/gguf/tiny-voca-js.gguf -o tiny-voca.gguf
./tiny-voca --voice F2 "Hello! This is tiny voca." --output hello.wav
./tiny-voca --voice M2 'Dr. Smith paid $3.25 for two pens.' --output price.wav
```

By default the executable looks for `tiny-voca.gguf` in the working directory,
uses M2 and writes `tiny-voca.wav`. Pass `--model PATH` to use a different
location. Use the trusted v1 JS file. The loader supports its float32 and
Q8_0 tensors and assumes the v1 layouts and symbol order. It does not
validate every tensor shape or embedded table.

## What runs

- `gguf.blood` reads the tensor directory and embedded files. The model
  weights are unpacked once per process.
- `normalize.blood`, `numbers.blood`, `groups.blood` and `rewrite.blood`
  expand written forms and split long text into utterances.
- `engine.blood` resolves phrases, exceptions, function words and dictionary
  entries. `dictionary.blood` expands the two prefix-compressed streams.
  `homographs.blood` uses grammar rules and the trained context scores.
- `morphology.blood` handles regular endings and compounds. For an unknown
  spelling, `g2p.blood` runs the two bidirectional GRU layers and greedy CTC
  decoding. `convert.blood` aligns ARPABET symbols to letters and converts
  them to the model inventory. `sentence.blood` assigns stress and links words.
- `main.blood`, `layers.blood`, `transformer.blood` and `source.blood` run
  duration prediction, pitch, acoustic layers, seeded noise, pulses and
  FFT filtering. The matrix multiply processes eight frames together with
  two four-lane SIMD vectors. `cli.blood` limits the peak and writes PCM16.

## Check pronunciation

```sh
blood check
blood lint
blood test
./tiny-voca --tokens "I read the book. I will read it again."
./tiny-voca --vectors path/to/vectors/*.tsv
```

`--tokens` prints the raw phonemizer output for one input, before the CLI
adds final punctuation or splits sentences. The first column gives two hex
digits per ID. The second gives one stress digit per ID. The vector runner
reads Python Dizione v4 TSV files, prints up to five mismatches per file and
exits with status 1 if any case differs.

Results against the Python vectors from Dizione revision `e0f3306`, using
GGUF SHA-256 `8436ad1c9b57c3533c925588a1b3563f906079a89c081ac0bec9f31ad6e28653`.
A match requires every ID and stress digit in a text to agree.

| Input set | Exact matches | Differences | Match rate |
| --- | ---: | ---: | ---: |
| Dataset | 8,663 / 8,737 | 74 | 99.15% |
| Tricky sentences | 220 / 236 | 16 | 93.22% |
| Generated | 2,560 / 5,000 | 2,440 | 51.20% |

This is an experimental port. The generated set includes fragments, mixed
scripts, punctuation and unusual number combinations. The Blood rules cover
less of that input than the Python reference. Differences also remain in
stretched spellings, file names, alphanumeric identifiers and some unknown
words. Use the Python reference when exact pronunciation matters.

## End-to-end comparison

```sh
taskset -c 0 node compare.mjs tiny-voca.gguf
```

This optional test uses Node to launch both CLIs on the same logical CPU.
Each invocation starts a new process, loads the file, phonemizes one text,
synthesizes it and writes a WAV. The driver alternates execution order and
sums the median of three runs per text and voice. It compares the last pair
of files for each case. A length mismatch or a sample difference above one
PCM16 step fails the check. Only equal-length pairs count toward timings.

On a Boat small Linux x86-64 sandbox with an AMD EPYC CPU, Blood 0.0.26,
Clang 18.1.3 and Node 24.22.1, the ten JS test texts in both voices
produced 79.755 seconds of audio.

| CLI | Total time | Times real time |
| --- | ---: | ---: |
| Blood | 4.910 s | 16.25 |
| Node | 27.475 s | 2.90 |

Blood was 5.60 times faster in this run. All 20 lengths matched. Eighteen
WAVs were byte-identical. In the other two, the largest difference was
one PCM16 step. These texts cover a small subset of English. See the
larger phonemizer comparison above.

The CLI splits the first text into two sentences. The synthesis-only
comparison below uses its original single token sequence, so total audio
duration differs.

## Synthesis-only comparison

The original JS driver remains available for isolating model speed. It
reads the GGUF in Node, uses fixed token sequences and passes a private
packed batch to the Blood binary. Its timer excludes startup, model loading,
phonemization, file transfer and WAV encoding.

```sh
blood build -o synth
taskset -c 0 node run.mjs tiny-voca.gguf
```

An earlier run on a Boat small Linux x86-64 sandbox used an AMD EPYC CPU,
Blood 0.0.26, Clang 18.1.3 and Node 24.22.1. Both runtimes used the same
GGUF and the 10 JS test sentences in both voices with seed zero.

| Runtime | Time for 79.2 seconds of audio | Times real time |
| --- | ---: | ---: |
| Blood | 4.102 s | 19.31 |
| Node | 16.590 s | 4.77 |

Blood was 4.04 times faster in this run. All 20 lengths matched. Across
1,900,800 samples, peak absolute difference was 3.58e-7 and RMS difference
was 7.65e-9. Timings on a shared VM can vary.
