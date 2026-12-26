declare module '*.wasm' {
  const wasm: Uint8Array<ArrayBuffer>;
  export default wasm;
}
