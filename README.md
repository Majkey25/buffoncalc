# BuffonCalc

[Run the experiment](https://majkey25.github.io/buffoncalc/) · [Simulation code](app.js) · [Tests](tests/)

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

Open [index.html](index.html) directly in a browser. Chart.js is [vendored locally](vendor/README.md). With Playwright and Chromium available, run `node --test tests/*.test.cjs`.

[MIT license](LICENSE) · [Privacy and terms](legal.html)

## Contributing

Anyone can contribute. See [Contributing](CONTRIBUTING.md) for the fork-and-PR process and how to check your change.
