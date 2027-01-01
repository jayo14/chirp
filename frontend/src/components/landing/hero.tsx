import Image from 'next/image';
import { ExampleTag, GetChirp, Message, display, serif, shell } from './kit';
import { ScrollStage } from './landing-client';

/** The first screen: the worry in one line, then a photo with the buried message and the reminder that saves it. */
export function Hero() {
  return (
    <section className="pt-28 sm:pt-32">
      <div className={shell}>
        <h1 className={`${display} text-[clamp(2.9rem,7.1vw,6.9rem)] font-bold leading-[.93] tracking-[-.055em]`}>
          The assignment is in <br className="hidden md:block" />the group chat. <em className={`${serif} text-[#1B5E3B]`}>Somewhere.</em>
        </h1>
        <div className="mt-7 flex flex-col gap-7 md:flex-row md:items-end md:justify-between">
          <p className="max-w-[38rem] text-[19px] leading-relaxed [text-wrap:pretty] text-[#12291C]/80">
            Chirp finds assignments in your class WhatsApp group, checks them with your course rep, and reminds everyone before they are due.
          </p>
          <div className="shrink-0"><GetChirp /></div>
        </div>
      </div>

      <ScrollStage className="hero-stage mt-10" from={0.5} to={-0.15}>
        <div className="relative aspect-[4/5] min-h-[30rem] w-full overflow-hidden sm:min-h-0 sm:aspect-[4/3] lg:aspect-[16/9]">
          <Image src="/landing/student-phone.jpg" alt="A student on a campus bench smiling at his phone" fill priority sizes="100vw" className="object-cover object-[76%_50%] sm:object-[50%_35%]" />
          <div className="absolute inset-x-4 top-4 grid content-start gap-2 sm:left-[5%] sm:right-auto sm:top-[7%] sm:w-[min(23rem,38%)] sm:gap-3">
            <div className="chatter"><Message who="Ade, course rep">CSC 301 stack project, questions 1 to 4. Submit Friday 5pm.</Message></div>
            <div className="chatter chatter-2 hidden sm:block"><Message who="Tobi">Who has the question abeg?</Message></div>
            <div className="chatter chatter-3 hidden sm:block"><Message who="Zainab">Is it Friday or Monday??</Message></div>
          </div>
          <div className="reminder absolute inset-x-4 bottom-4 sm:left-[5%] sm:right-auto sm:bottom-[7%] sm:w-[min(25rem,42%)]">
            <Message who="Chirp" bot className="!max-w-none w-full !rounded-[1.5rem] !p-5 shadow-[0_18px_40px_-18px_rgba(18,41,28,.55)]">
              <ExampleTag className="absolute right-4 top-4" />
              <div className={`${display} text-[21px] font-bold tracking-[-.02em]`}>⏰ Assignment reminder</div>
              <div className="mt-2">Course: <b>CSC 301 – Data Structures</b></div>
              <div>Deadline: <b>Friday, 5:00 PM</b></div>
            </Message>
          </div>
        </div>
      </ScrollStage>
    </section>
  );
}
