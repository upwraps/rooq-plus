export interface MenuItem {
  label: string;
  action: () => void;
  danger?: boolean;
  sep?: boolean;
}

export type Action = 'import' | 'paste' | 'chess960' | 'looks';
