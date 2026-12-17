/** Một lượt tìm web: chữ trả về, các địa chỉ mô hình thật sự đã mở hoặc trích, và số token. */
export interface ResearchCall {
  text: string;
  /** Địa chỉ đã gặp trong lượt này (kết quả tìm, trang đã mở, chú thích trích dẫn). Mọi nguồn nêu trong chữ phải nằm trong đây. */
  observedUrls: string[];
  model: string;
  usage: { input: number; output: number };
}

/** Một việc mô hình vừa làm giữa lượt: tìm một câu, hoặc mở một trang. */
export type ResearchProgress = { kind: 'search'; query: string } | { kind: 'read'; url: string };

export interface ResearchCallOptions {
  /** Việc cần làm, đã gồm cả luật trả lời. */
  input: string;
  timeoutMs: number;
  effort?: 'low' | 'medium';
  /** Gọi mỗi khi mô hình tìm hay mở một trang lúc lượt còn chạy; chỉ có khi nhà cung cấp phát luồng. */
  onProgress?: (progress: ResearchProgress) => void;
}

/** Việc tìm web mà bộ nghiên cứu cần từ nhà cung cấp; Worker và Express mỗi nơi tự đưa vào. */
export interface ResearchClient {
  search(options: ResearchCallOptions): Promise<ResearchCall>;
}
