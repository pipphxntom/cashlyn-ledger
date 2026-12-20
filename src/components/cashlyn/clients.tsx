import { useEffect, useRef, useState } from "react";

const CAUSES = ["Process", "Power", "Terms", "Distress", "Unnamed"] as const;

type Work = {
  region: "India" | "Europe";
  trade: string;
  source: string;
  role: string;
  bars: number[];
  glyphs: number[];
  rows: number[];
  quote: string;
  delay: number;
};

const WORK: Work[] = [
  {
    region: "India",
    trade: "Auto components",
    source: "Tally",
    role: "Head of collections",
    bars: [64, 12, 8, 6, 10],
    glyphs: [26, 12, 34, 16, 22, 10],
    rows: [92, 70, 84, 46, 61],
    delay: 0,
    quote:
      "We gave the aging to a frontier model first. It wrote a confident note about our largest customers and told us to follow up harder. Its total did not match the file. This one did. The cash was invoices that left with no purchase order, and a payable inbox that had been dead for a year. A model can borrow the words. It has not done the job.",
  },
  {
    region: "India",
    trade: "Pharma distribution",
    source: "Zoho",
    role: "Finance controller",
    bars: [44, 18, 14, 6, 18],
    glyphs: [18, 28, 14, 22, 30, 12, 16],
    rows: [78, 88, 52, 67, 40],
    delay: 0.6,
    quote:
      "The model invented disputes. We have no dispute column, and it named them anyway. Cashlyn would not. It stopped until the grand total tied, and it only called a cause the export could support. I have paid for advice that was less careful. The gap is not intelligence. It is knowing what an aging is allowed to say.",
  },
  {
    region: "India",
    trade: "OEM supply",
    source: "Excel",
    role: "Promoter, finance",
    bars: [24, 30, 32, 6, 8],
    glyphs: [30, 14, 20, 36, 12, 24],
    rows: [96, 58, 74, 81, 43],
    delay: 1.2,
    quote:
      "We did not have an ERP export. We had a customer portal dumped to Excel. The model summarized it as a story. Cashlyn asked which column was the due date, tied the grand total, and stopped on the rows that did not. That argument, column by column, is what a chat window would not have. The skill is the mapping, not the paragraph.",
  },
  {
    region: "Europe",
    trade: "Industrial distribution",
    source: "Exact",
    role: "CFO",
    bars: [28, 46, 14, 4, 8],
    glyphs: [14, 32, 18, 26, 12, 20, 16],
    rows: [86, 64, 90, 48, 72],
    delay: 0.3,
    quote:
      "A frontier model drafted the DSO note for our board. It read well, and not one bucket tied to the export. Cashlyn took our as-of date, matched the book, and split what a cadence can move from what a large account pays only when it decides. Vocabulary is cheap. The trade is not, and no AI company has sat on that book.",
  },
  {
    region: "Europe",
    trade: "Specialty chemicals",
    source: "SAP",
    role: "Head of credit",
    bars: [40, 36, 12, 5, 7],
    glyphs: [22, 16, 28, 12, 34, 18],
    rows: [70, 94, 55, 78, 36],
    delay: 0.9,
    quote:
      "The model told us to offer a settlement discount. That would have paid a concession to an account that already pays when it feels like it. The read pulled that power away from the process cash, which is the only part a tighter motion brings in. That cut is a skill. It is not in the weights.",
  },
];

function Stage({ work }: { work: Work }) {
  const ref = useRef<HTMLDivElement>(null);
  const [play, setPlay] = useState(0);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer = 0;
    const start = () => {
      if (timer) return;
      setPlay((n) => n + 1);
      timer = window.setInterval(() => setPlay((n) => n + 1), 4600);
    };
    const stop = () => {
      if (!timer) return;
      window.clearInterval(timer);
      timer = 0;
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) start();
        else stop();
      },
      { threshold: 0.35 },
    );
    observer.observe(node);
    return () => {
      stop();
      observer.disconnect();
    };
  }, []);

  return (
    <div ref={ref} className="flash-stage relative overflow-hidden rounded-xl bg-ink px-4 py-4" aria-hidden="true">
      <div key={play}>
        <div className="flash-scan" style={{ animationDelay: `${work.delay}s` }} />
        <div className="space-y-2.5">
          {CAUSES.map((cause, index) => (
            <div key={cause} className="grid grid-cols-[5.4rem_minmax(0,1fr)] items-center gap-3">
              <span className="text-[0.68rem] tracking-wide text-stone uppercase">{cause}</span>
              <div className="h-1.5 overflow-hidden rounded-full bg-surface">
                <div
                  className="flash-bar h-full rounded-full bg-gold"
                  style={{ width: `${work.bars[index]}%`, animationDelay: `${work.delay + index * 0.08}s` }}
                />
              </div>
            </div>
          ))}
        </div>
        <p className="mt-5 text-[0.68rem] tracking-[0.14em] text-stone uppercase">Figure</p>
        <div className="mt-2 flex items-end gap-1.5">
          {work.glyphs.map((width, index) => (
            <span
              key={index}
              className="flash-block h-8 rounded-sm bg-cream"
              style={{ width, animationDelay: `${work.delay + index * 0.07}s` }}
            />
          ))}
        </div>
        <p className="mt-4 text-[0.68rem] tracking-[0.14em] text-stone uppercase">Parties</p>
        <div className="mt-2 space-y-1.5">
          {work.rows.map((width, index) => (
            <div key={index} className="h-1.5 rounded-sm bg-cream/20" style={{ width: `${width}%` }} />
          ))}
        </div>
      </div>
    </div>
  );
}

export function ClientColumn() {
  return (
    <section id="clients" className="no-print">
      <div className="grid items-start gap-8 lg:grid-cols-[16rem_minmax(0,38rem)] lg:justify-between lg:gap-16">
        <div className="lg:sticky lg:top-24">
          <p className="eyebrow">Our clients</p>
          <h2 className="mt-3 text-3xl tracking-tight text-cream sm:text-4xl">
            Names <em className="font-serif font-normal italic">held</em>.
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-stone">
            India and Europe. The figure, the parties, and the legal name are not on the card. The shape of the read
            is. Then what they said after a frontier model had already had the file.
          </p>
          <p className="mt-4 font-serif text-lg leading-snug text-cream italic">
            What no AI company can ship is the judgment. That is the work.
          </p>
        </div>
        <div className="space-y-5">
          {WORK.map((work) => (
            <article key={work.trade} className="card px-5 py-6 sm:px-7 sm:py-7">
              <div className="flex items-baseline justify-between gap-4">
                <p className="eyebrow">{work.region}</p>
                <p className="text-xs tracking-wide text-stone uppercase">{work.source}</p>
              </div>
              <h3 className="mt-3 text-2xl tracking-tight">{work.trade}</h3>
              <p className="mt-1 text-sm text-stone">Name held. Figure held. Parties held.</p>
              <div className="mt-5">
                <Stage work={work} />
              </div>
              <blockquote className="mt-6 font-serif text-xl leading-snug text-cream italic">{work.quote}</blockquote>
              <p className="mt-4 text-sm text-stone">{work.role} · name held</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
