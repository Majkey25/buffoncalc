# BuffonCalc

[Run the experiment](https://majkey25.github.io/buffoncalc/) · [Simulation code](engine/src/buffon.blood) · [Tests](tests/)

Drop needles onto parallel lines and estimate how often they cross. Set the needle length and line spacing to the same value. About **64 out of 100** throws should cross a line in the long run. A single batch of 100 can look quite different.

## Read the charts

For a needle of length *l* no longer than the line spacing *t*, the crossing probability is **2l / (πt)**. At equal length and spacing this gives 2 / π. The simulator uses a separate formula for longer needles.

```mermaid
flowchart TD
    R["Random angle and distance to nearest line"] --> D{"Does half the needle reach the line?"}
    D -->|Yes| K["Count one crossing"]
    D -->|No| N["Count one throw"]
    K --> N
    N --> P["Crossings divided by throws"]
    P --> E["Compare with theoretical probability"]
```

The crossing test is `x <= (l / 2) * sin(theta)`. The canvas shows individual throws. The charts track the running estimate and its error, which can increase temporarily even as the sample grows.

## Repeat a run

Choose a seed, record the length, spacing and throw count, then restart with the same settings. Compare the final counts. Switch between Czech and English to read the explanations in either language.

Open [index.html](index.html) directly in a browser. The simulation runs locally for up to 50 million throws. On the hosted site, animated runs above one million use a web worker. Offline files and browsers that block workers process smaller batches on the page. Only the last 250 needles can appear on the canvas.

## Rebuild and test

With a seed, the page loads the [Blood 0.0.23](https://github.com/anomalyco/blood/releases/tag/v0.0.23) simulation compiled to WebAssembly. JavaScript handles runs without a seed and provides a fallback when WebAssembly is unavailable. Both paths use the same crossing test and advance the generator four times per throw. [Chart.js](vendor/README.md) runs locally.

For a quick check, set the spacing to 10, length to 5, seed to 5 and throw count to 2,000,000. The result should be 636,019 crossings.

With Blood 0.0.23, Clang with the wasm32 target, `wasm-ld` and Node.js on your path, run these commands from the repository root.

```sh
cd engine
blood test --engine vm
blood test --engine vm --fuzz 256 -k "a batch"
blood check
blood lint
cd ..
node engine/build.mjs
node --test tests/engine.test.cjs
```

Commit [the browser module](engine/wasm.js) with its source. Its base64 wrapper lets the page load it from disk without a server. With Playwright and Chromium available, run `node --test tests/*.test.cjs` to include the browser tests.

## Why use two paths?

In revision `1494f4b`, each unseeded throw crossed from WebAssembly to JavaScript four times for `Math.random`. For 250,000 throws in batches of 5,000, that took 20.94 ms versus 15.70 ms in JavaScript. With seed 5, the current Blood implementation took 7.17 ms versus 25.95 ms in JavaScript.

Run `node tests/benchmark.cjs` to compare the selected path with JavaScript. To reproduce the earlier comparison, run the same script by absolute path from a checkout of `1494f4b`. Both unseeded columns now use JavaScript. These Windows measurements used Node 26.15.1 and the median of nine runs after three warmups. They exclude startup, worker messages and drawing.

[MIT license](LICENSE) · [Privacy and terms](legal.html)

## Contributing

Anyone can contribute. See [Contributing](CONTRIBUTING.md) for the fork-and-PR process and how to check your change.
