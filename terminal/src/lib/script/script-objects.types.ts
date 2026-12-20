import type { HlineStyleKind, ShapeSizeKind } from './script.types';

export interface ScriptBoxOutput {
  id: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  xloc: 'bar_index' | 'bar_time';
  bgcolor: string | null;
  borderColor: string | null;
  borderWidth: number;
  borderStyle: HlineStyleKind;
  extend: 'none' | 'left' | 'right' | 'both';
  text: string;
  textColor: string;
  textSize: ShapeSizeKind;
  deleted?: boolean;
}

export interface ScriptLabelOutput {
  id: string;
  x: number;
  y: number;
  xloc: 'bar_index' | 'bar_time';
  yloc: 'price' | 'abovebar' | 'belowbar';
  text: string;
  color: string | null;
  textColor: string;
  style: string;
  size: ShapeSizeKind;
  deleted?: boolean;
}

export interface ScriptLineOutput {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  xloc: 'bar_index' | 'bar_time';
  color: string;
  width: number;
  style: HlineStyleKind;
  extend: 'none' | 'left' | 'right' | 'both';
  deleted?: boolean;
}
