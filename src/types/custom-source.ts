export interface CustomSource {
  id: string;
  name: string;
  url: string;
  type: string;
  region?: string;
  lang?: string;
  enabled: boolean;
  createdAt: number;
}

export interface CustomSourceInput {
  name: string;
  url: string;
  type: string;
  region?: string;
  lang?: string;
}
