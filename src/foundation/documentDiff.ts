export type DocumentLineChange = {
  line: number;
  kind: 'added' | 'modified';
  baselineFromLine?: number;
  baselineToLine?: number;
};

export type DeletedGap = {
  boundary: number;
  baselineFromLine: number;
  baselineToLine: number;
};

export type DocumentDiff = {
  lineChanges: DocumentLineChange[];
  deletedGaps: DeletedGap[];
  currentToBaselineLine: Int32Array;
  hitTimeout: boolean;
  failed: boolean;
};
