declare module 'essentia.js/dist/essentia-wasm.es.js' {
  export interface EssentiaVectorFloat {
    size(): number;
    get(index: number): number;
    push_back(value: number): void;
    delete(): void;
  }

  export interface EssentiaVectorString {
    size(): number;
    get(index: number): string;
    delete(): void;
  }

  export interface EssentiaVectorVectorFloat {
    size(): number;
    get(index: number): EssentiaVectorFloat;
    push_back(value: EssentiaVectorFloat): void;
    delete(): void;
  }

  export const EssentiaWASM: {
    VectorFloat: new () => EssentiaVectorFloat;
    VectorVectorFloat: new () => EssentiaVectorVectorFloat;
    [key: string]: unknown;
  };
}

declare module 'essentia.js/dist/essentia.js-core.es.js' {
  import type EssentiaCore from 'essentia.js/dist/core_api';
  type Essentia = EssentiaCore;
  const Essentia: { new (wasmModule: unknown): EssentiaCore };
  export default Essentia;
}
