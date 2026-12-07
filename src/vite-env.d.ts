/// <reference types="vite/client" />

declare module "dxf-parser" {
  export interface DxfVertex {
    x: number;
    y: number;
    z?: number;
  }

  export interface DxfEntity {
    type: string;
    layer?: string;
    vertices?: DxfVertex[];
    center?: DxfVertex;
    radius?: number;
    startAngle?: number;
    endAngle?: number;
    shape?: boolean;
  }

  export interface DxfParsed {
    entities?: DxfEntity[];
    tables?: {
      layer?: {
        layers?: Record<string, { name: string; color?: number }>;
      };
    };
  }

  export default class DxfParser {
    parseSync(dxfString: string): DxfParsed | null;
  }
}
