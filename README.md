# BuffonCalc

[Run the experiment](https://majkey25.github.io/buffoncalc/) · [Simulation code](src/app.ts) · [Tests](tests/)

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

Try [one million throws in fast mode](https://majkey25.github.io/buffoncalc/?N=1000000&seed=42&fast=1).
The optional `fast=1` parameter groups 20 chart samples per animation frame.
Step mode still shows each throw. Use `engine=ts` or `engine=blood` to compare
the TypeScript and experimental Blood counters with the default Rust counter.
An empty seed uses the browser's random generator. The simulator also runs
in TypeScript if the browser blocks WebAssembly.

## Build and test

Use Node.js 24 and run `npm ci`, `npx playwright install chromium` and
`npm test`. To build without testing, run `npm run build`. Open
`dist/index.html` directly or serve the entire `dist` directory. Solid 2
updates the interface. [Chart.js](vendor/README.md) and both
[WebAssembly modules](engine/README.md) are local. GitHub Pages publishes
the tested directory from Actions on pushes to main.

[MIT license](LICENSE) · [Privacy and terms](legal.html)

## Contributing

Anyone can contribute. See [Contributing](CONTRIBUTING.md) for the fork-and-PR process and how to check your change.
