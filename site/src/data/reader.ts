export type Outcome = 'right' | 'missed' | 'wrong';

// `value` is the answer as the line writes it, when it is a number.
export type ReaderLine = { text: string; proof: boolean; value?: string | null };

export type ReaderQuestion = {
  question: string;
  outcome: Outcome;
  // Null when the reader gave no answer, and when the document has none.
  said: string | null;
  key: string | null;
  heading?: string | null;
  page?: number;
  lines?: ReaderLine[];
};

export type ReaderSet = { company: string; url: string; questions: ReaderQuestion[] };
