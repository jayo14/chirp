import { FileText, Forward, Image as Photo, MessageSquareText } from 'lucide-react';
import { Message, h2, serif, shell } from './kit';
import { ScrollWords, StickySteps, type Step } from './landing-client';

const READS = [[MessageSquareText, 'Typed messages'], [Photo, 'Photos of the question'], [FileText, 'PDFs'], [Forward, 'Forwarded messages']] as const;

/** What Chirp can read. Every item here is handled by the backend today. */
export function ReadsStrip() {
  return (
    <section aria-label="What Chirp reads" className={`${shell} py-12`}>
      <ul className="m-0 grid list-none grid-cols-2 gap-x-6 gap-y-5 p-0 lg:flex lg:justify-between">
        {READS.map(([Icon, label]) => (
          <li key={label} className="flex items-center gap-3 text-[17px] font-semibold"><Icon aria-hidden className="size-6 shrink-0 text-[#1B5E3B]" strokeWidth={2} />{label}</li>
        ))}
      </ul>
    </section>
  );
}

export function Worry() {
  return (
    <section className={`${shell} py-28 sm:py-44`}>
      <div className="max-w-[70rem]">
        <ScrollWords text="Someone posted it on Tuesday. By Thursday it was under two hundred messages, a birthday and an argument about lunch. On Friday, somebody asks: was there an assignment?" />
      </div>
    </section>
  );
}

const STEPS: Step[] = [
  {
    title: 'Someone posts it, like always',
    text: 'Typed out, snapped off the board or sent as a PDF. Chirp picks the assignment out of the chatter and works out the course, the questions and the deadline.',
    place: 'Class group',
    visual: (
      <div className="grid gap-3">
        <Message who="Tobi">Who is going for lunch</Message>
        <Message who="Ade, course rep" className="ring-[3px] ring-[#7AC943]">CSC 301 stack project, questions 1 to 4. Submit Friday 5pm.
          <span className="mt-3 flex items-center gap-2 rounded-xl bg-[#FAF8EE] px-3 py-2.5 text-[14px] font-semibold"><FileText aria-hidden className="size-5 text-[#1B5E3B]" />CSC301_project.pdf</span>
        </Message>
        <Message who="Zainab">Save me a seat o</Message>
      </div>
    ),
  },
  {
    title: 'Your course rep says yes',
    text: 'The rep gets one card in a private chat and replies yes or no. If the course or the date is missing, Chirp asks. Nothing is posted to the class before that.',
    place: 'Course rep’s private chat with Chirp',
    visual: (
      <div className="grid gap-3">
        <Message who="Chirp" bot>
          <b>📥 New assignment · CSC 301 · Stack project</b>
          <div className="mt-1.5">📅 Due: Friday, 5:00 PM</div><div>📎 1 file</div>
          <div className="mt-3 text-[#12291C]/75">Reply <b>yes</b> to publish or <b>no</b> to reject.</div>
        </Message>
        <Message mine>yes</Message>
        <Message who="Chirp" bot><b>✅ Published · CSC 301 · Stack project</b></Message>
      </div>
    ),
  },
  {
    title: 'The class gets one clear post',
    text: 'Course, questions, deadline and the lecturer’s original file, together. When a classmate asks about it later, Chirp tags them on that post instead of sending it all again.',
    place: 'Class group',
    visual: (
      <div className="grid gap-3">
        <Message who="Chirp" bot>
          <b>📚 New assignment</b>
          <div className="mt-1.5">Course: <b>CSC 301 – Data Structures</b></div><div>Submission deadline: <b>Friday, 5:00 PM</b></div>
          <span className="mt-3 flex items-center gap-2 rounded-xl bg-[#FAF8EE] px-3 py-2.5 text-[14px] font-semibold"><FileText aria-hidden className="size-5 text-[#1B5E3B]" />CSC301_project.pdf</span>
        </Message>
        <Message who="Tobi">When is the deadline for CSC 301?</Message>
        <Message who="Chirp" bot><b className="text-[#1B5E3B]">@Tobi</b> it’s in the message above ⬆️</Message>
      </div>
    ),
  },
  {
    title: 'Everyone hears it again in time',
    text: 'A reminder goes out 24 hours before the deadline. If only a day was given, it goes out at 5 PM the evening before and 8 AM that morning. Sundays bring a list of what is still open.',
    place: 'Class group, Thursday 5:00 PM',
    visual: (
      <div className="grid gap-3">
        <Message who="Chirp" bot>
          <b>⏰ Assignment reminder</b>
          <div className="mt-1.5">Course: <b>CSC 301 – Data Structures</b></div><div>Deadline: <b>Friday, 5:00 PM</b></div>
          <div className="mt-2 text-[#12291C]/75">The assignment is below, and the deadline is close. Please submit on time.</div>
        </Message>
        <Message who="Zainab">Ah. Thank you Chirp</Message>
      </div>
    ),
  },
];

export function HowItWorks() {
  return (
    <section id="how" className={`${shell} scroll-mt-24 pb-24`}>
      <div className="flex flex-wrap items-end justify-between gap-6 pb-6 lg:pb-0">
        <h2 className={`${h2} max-w-[52rem]`}>From buried message to <em className={`${serif} text-[#1B5E3B]`}>everybody knows</em>.</h2>
      </div>
      <StickySteps steps={STEPS} />
    </section>
  );
}
