import { HeroVideo } from "./hero-video";
import { HeroWord } from "./hero-word";
import { SearchBox } from "./search-box";

// The home page hero, after charlesleclerc.com: the film in an inset frame on a grid, with
// notched corners (a label top left, search bottom right) and one giant animated word.
export function Hero() {
  return (
    <section className="hero-grid relative px-2 pb-2 pt-2 sm:px-3 sm:pb-3">
      <div className="hero-frame relative isolate h-[calc(100svh-11.5rem)] min-h-[460px] sm:h-[calc(100svh-5rem)] sm:min-h-[520px] overflow-hidden rounded-[18px]">
        <HeroVideo />
        {/* even darkening, deeper at the edges, so the word and the notches read */}
        <div aria-hidden className="absolute inset-0 bg-[rgb(15_20_18/0.38)]" />
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_35%,rgb(15_20_18/0.55)_100%)]" />

        <div className="absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
          <HeroWord />
        </div>
      </div>

      {/* the notches sit in the page background, cut out of the frame's corners */}
      <div className="absolute left-2 top-2 flex sm:top-3 h-[var(--nl-h)] w-[var(--nl-w)] items-center px-4 sm:left-3">
        <p className="label leading-snug text-muted"><span className="hidden sm:inline">Fair values<br /></span>Europe&apos;s top five</p>
      </div>
      <div className="absolute bottom-2 right-2 flex h-[var(--nr-h)] w-[var(--nr-w)] items-center pl-6 pr-0.5 sm:bottom-3 sm:right-3 sm:pr-1">
        <SearchBox placeholder="Search players, clubs, countries" dropUp />
      </div>
    </section>
  );
}
