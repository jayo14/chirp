import { Plus } from 'lucide-react';
import { h2, shell } from './kit';

const QA = [
  ['How do I add Chirp to our group?', 'Fill in a short form, add the Chirp number to your group like any other participant, then send one link message in the group. A group admin has to send it.'],
  ['Do students need to install anything?', 'No. Everyone stays in the WhatsApp group you already have.'],
  ['Does it post without asking anyone?', 'No. An assignment found in the group waits for an admin to approve it. Until then nothing is posted and no reminder goes out.'],
  ['What if it gets a course or a date wrong?', 'When Chirp is not sure, it asks. Admins can change the title, course or deadline before and after an assignment is posted, and the class is told what changed.'],
  ['Does Chirp read everything we say?', 'It reads messages in the group it was linked to, and anything you send it privately, only to find assignments. Parts of an assignment may be processed by an AI service. The privacy policy lists what is stored.'],
  ['Will it do my assignment for me?', 'It can write a first draft when you ask with /draft. The draft can be wrong. You check it, finish it and submit it yourself.'],
  ['Can it read voice notes or videos?', 'Not yet. It reads text, photos and documents.'],
] as const;

export function Faq() {
  return (
    <section id="faq" className={`${shell} grid scroll-mt-24 gap-10 py-24 lg:grid-cols-[1fr_1.45fr]`}>
      <h2 className={`${h2} lg:sticky lg:top-32 lg:self-start`}>Before you add it</h2>
      <div className="grid gap-3">
        {QA.map(([q, a]) => (
          <details key={q} name="faq" className="faq group rounded-[1.5rem] bg-white px-6">
            <summary className="flex min-h-[4.5rem] cursor-pointer list-none items-center justify-between gap-4 rounded-[1.5rem] text-[19px] font-semibold focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#1B5E3B] [&::-webkit-details-marker]:hidden">{q}<Plus aria-hidden className="size-6 shrink-0 text-[#1B5E3B] transition-transform duration-300 group-open:rotate-45" /></summary>
            <p className="max-w-[38rem] pb-6 text-[17px] leading-relaxed text-[#12291C]/80 [text-wrap:pretty]">{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
