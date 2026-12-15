// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// What each card says and looks like. Pure: a card and the year's figures in, markup out.
// Elements carrying data-href become the card's linked areas in the web version; nothing drawn
// may only make sense when it can be clicked, because the same picture is downloaded and filmed.

import { entryUrl, profileUrl } from '@b-oss/b-api-web';
import { BLIPFOTO_LOGO } from '@b-oss/b-wrap26-core';
import type {
  Card,
  Metric,
  NameCount,
  PlacedName,
  ScoredEntry,
  WrapStats,
} from '@b-oss/b-wrap26-core';

import { count, esc, fit, list, longDay, monthName, num } from './format.js';

export interface DrawnCard {
  /** A single <section>. */
  html: string;
  /** Short name, for lists of cards. */
  title: string;
  /** What the card says, for screen readers. */
  alt: string;
}

const MONTH_LETTERS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Each `title` is stored in shared links as the key of its card (`cardKey` in
 * b-wrap26/src/share.ts): do not reword one after launch. */
const AWARDS: Record<Metric, { colour: string; title: string; won: string }> = {
  views: { colour: 'views', title: 'Most viewed blip', won: 'most viewed' },
  stars: { colour: 'stars', title: 'Most starred blip', won: 'most starred' },
  hearts: { colour: 'hearts', title: 'Most hearted blip', won: 'most hearted' },
  comments: { colour: 'comments', title: 'Most talked-about blip', won: 'most talked-about' },
};

const titleOf = (entry: ScoredEntry): string => entry.title || 'Untitled';

/** Where the last card points. Drawn as text; the web version makes it a link. */
const BLIPFOTO_URL = 'https://blipfoto.com';

const linkTo = (href: string, label: string): string =>
  `data-href="${esc(href)}" data-label="${esc(label)}"`;

const blipLink = (entry: ScoredEntry): string => linkTo(entryUrl(entry.id), titleOf(entry));

/** `main` photos must load for the card to be worth keeping; mosaic tiles may be missed. */
const photo = (url: string, kind: 'main' | 'tile', extra = ''): string =>
  `<img data-photo="${kind}" src="${esc(url)}" alt=""${extra}>`;

const monthLetters = `<div class="ml">${MONTH_LETTERS.map((m) => `<span>${m}</span>`).join('')}</div>`;

const figure = (value: string, label: string): string =>
  `<div><b>${esc(value)}</b><span>${esc(label)}</span></div>`;

/** Numbered by each name's own place when it carries one, otherwise in order. */
function nameList(names: (NameCount | PlacedName)[]): string {
  const rows = names.map(
    ([name, n, place], i) =>
      `<li ${linkTo(profileUrl(name), name)}><em>${place ?? i + 1}</em><span>${esc(name)}</span><span class="n">${num(n)}</span></li>`,
  );
  return `<ol class="fans">${rows.join('')}</ol>`;
}

/** How much of the year the favourite camera took, in round words that stay true. */
export function cameraShare(share: number): string {
  const steps: [number, string][] = [
    [0.95, 'nearly all'],
    [0.85, '9 in 10'],
    [0.7, '3 in 4'],
    [0.6, '2 in 3'],
    [0.45, 'half'],
    [0.3, '1 in 3'],
    [0.22, '1 in 4'],
  ];
  const fraction = steps.find(([least]) => share >= least)?.[1];
  return fraction ? `took ${fraction} of your blips this year.` : 'was your most-used camera.';
}

export function drawCard(card: Card, stats: WrapStats): DrawnCard {
  const { year, username, totals } = stats;
  const byId = new Map(stats.entries.map((e) => [e.id, e]));
  const entry = (id: string): ScoredEntry => {
    const found = byId.get(id);
    if (!found) throw new Error(`Card refers to a blip that is not in the year: ${id}`);
    return found;
  };
  const brand = `<div class="brand"><span>${esc(username)}</span><span>Blipfoto ${year}</span></div>`;
  /** The Blipfoto logo, in white, on the Blipfoto title-bar colour; the name gives way first. */
  const band = `<div class="band">${BLIPFOTO_LOGO.replace('<svg ', `<svg ${linkTo(BLIPFOTO_URL, 'Blipfoto')} `)}<div class="who"><span class="n">${esc(username)}</span><span class="y"> · ${year}</span></div></div>`;
  const section = (colour: string, body: string, classes = ''): string =>
    `<section class="slide ${classes} c-${colour}">${brand}${body}</section>`;
  const pad = (colour: string, body: string, classes = ''): string =>
    section(colour, `<div class="pad">${body}</div>`, classes);
  const photoCard = (colour: string, shown: ScoredEntry, caption: string): string =>
    section(
      colour,
      `<div class="photo" ${blipLink(shown)}>${photo(shown.imageUrl, 'main')}</div><div class="cap">${caption}</div>`,
    );
  const heading = (shown: ScoredEntry): string => `<h2>${esc(titleOf(shown))}</h2>`;
  const soFar = stats.partial ? ' so far' : '';

  switch (card.kind) {
    case 'cover': {
      const tiles = card.mosaic.map((tile) => {
        const shown = entry(tile.entryId);
        return `<div class="t" ${blipLink(shown)}>${photo(tile.thumbnailUrl, 'tile')}</div>`;
      });
      const name = `${username}'s ${year}, wrapped`;
      return {
        title: 'Cover',
        alt: `${name}. A year of blips, and the ones everyone loved most.`,
        // Only the cover carries the title band, so it replaces the floating overlay here.
        html: `<section class="slide dark intro c-blipfoto">${band}<div class="mosaic">${tiles.join('')}</div><div class="pad"><h1${fit(name, 73, 40)}>${esc(name)}</h1><p class="lead">A year of blips, and the ones everyone loved most.</p></div></section>`,
      };
    }
    case 'days': {
      const blipped = stats.calendar.flat().filter(Boolean).length;
      const kick = stats.partial ? 'So far this year you blipped' : `In ${year} you blipped`;
      const lead =
        blipped >= stats.days
          ? `days in a row. Not a single day missed${soFar}.`
          : `days out of ${num(stats.days)}. Longest run: ${count(stats.longestStreak, 'days')} in a row.`;
      const months = stats.calendar.map(
        (m) => `<div>${m.map((on) => `<span class="${on ? '' : 'off'}"></span>`).join('')}</div>`,
      );
      return {
        title: 'Days blipped',
        alt: `${kick} ${num(blipped)} ${lead}`,
        html: pad(
          'score',
          `<p class="kick">${kick}</p><div class="big">${num(blipped)}</div><p class="lead">${lead}</p><div class="cal">${months.join('')}</div>${monthLetters}`,
        ),
      };
    }
    case 'views': {
      const per = `times. That's about ${num(Math.round(totals.views / totals.blips))} views for every blip.`;
      const others: [number, string][] = [
        [totals.stars, totals.stars === 1 ? 'star' : 'stars'],
        [totals.hearts, totals.hearts === 1 ? 'heart' : 'hearts'],
        [totals.comments, totals.comments === 1 ? 'comment' : 'comments'],
        [stats.fanCount, stats.fanCount === 1 ? 'person commented' : 'people commented'],
      ];
      return {
        title: 'Views',
        alt: `Your blips were viewed ${num(totals.views)} ${per} ${others.map(([n, l]) => `${num(n)} ${l}`).join(', ')}.`,
        html: pad(
          'violet',
          `<p class="kick">Your blips were viewed</p><div class="big"${fit(num(totals.views), 95)}>${num(totals.views)}</div><p class="lead">${per}</p><div class="stats">${others.map(([n, l]) => figure(num(n), l)).join('')}</div>`,
        ),
      };
    }
    case 'milestone': {
      const m = stats.milestone;
      if (!m) throw new Error('Milestone card without a milestone');
      if (m.kind === 'passed') {
        const shown = entry(m.entryId);
        const since = stats.partial ? "You're now on" : 'You ended the year on';
        const meta = `${longDay(shown.date)} · blip number ${num(m.number)}. ${since} ${num(m.lifetime)}.`;
        return {
          title: 'Milestone',
          alt: `Milestone: blip number ${num(m.number)}, ${titleOf(shown)}. ${meta}`,
          html: photoCard(
            'stars',
            shown,
            `<p class="kick">Milestone</p><div class="big">#${num(m.number)}</div>${heading(shown)}<p class="meta">${esc(meta)}</p>`,
          ),
        };
      }
      const togo = `${m.gap === 1 ? 'blip' : 'blips'} to go until blip number ${num(m.number)}.`;
      const lands = `Keep going daily and it lands on ${longDay(m.date)}.`;
      const total = `${num(m.lifetime)} blips since you started.`;
      return {
        title: 'Coming up',
        alt: `Coming up: ${num(m.gap)} ${togo} ${lands} ${total}`,
        html: pad(
          'stars',
          `<p class="kick">Coming up</p><div class="big">${num(m.gap)}</div><p class="lead">${togo}</p><h2 class="foot">${esc(lands)}</h2><p class="lead gap">${total}</p>`,
        ),
      };
    }
    case 'award': {
      const award = AWARDS[card.metric];
      const shown = entry(card.entryId);
      const value = shown[card.metric];
      const unit = value === 1 ? card.metric.replace(/s$/, '') : card.metric;
      return {
        title: award.title,
        alt: `${award.title}: ${titleOf(shown)}, ${count(value, card.metric)}, ${longDay(shown.date)}.`,
        html: photoCard(
          award.colour,
          shown,
          `<p class="kick">${award.title}</p><div class="row"><div class="big">${num(value)}</div><span class="unit">${unit}</span></div>${heading(shown)}<p class="meta">${longDay(shown.date)}</p>`,
        ),
      };
    }
    case 'hidden-gem': {
      const shown = entry(card.entryId);
      const lead = `viewers starred it, ${card.timesUsual.toFixed(1)}× your usual rate.`;
      const meta = `${longDay(shown.date)} · ${count(shown.views, 'views')}, ${count(shown.stars, 'stars')}`;
      return {
        title: 'Hidden gem',
        alt: `Hidden gem: ${titleOf(shown)}. 1 in ${card.viewsPerStar} ${lead} ${meta}.`,
        html: photoCard(
          'violet',
          shown,
          `<p class="kick">Hidden gem</p><div class="row"><div class="big mid">1 in ${num(card.viewsPerStar)}</div></div><p class="lead">${lead}</p>${heading(shown)}<p class="meta">${meta}</p>`,
        ),
      };
    }
    case 'kit': {
      const kit = stats.kit;
      const favourite = kit?.cameras[0];
      if (!kit || !favourite) throw new Error('Kit card without camera details');
      const took = cameraShare(favourite[1] / kit.withDetails);
      const cameras =
        kit.cameras.length > 1
          ? `<ul class="kitlist">${kit.cameras.map(([name, n]) => `<li><span>${esc(name)}</span><span>${num(n)}</span></li>`).join('')}</ul>`
          : '';
      const habits: [string, string][] = [];
      if (kit.aperture) habits.push([kit.aperture, 'favourite aperture']);
      if (kit.iso) habits.push([`ISO ${num(kit.iso)}`, 'typical ISO']);
      if (kit.shutter) habits.push([kit.shutter, 'most-used shutter speed']);
      if (kit.highestIso) {
        const darkest = titleOf(entry(kit.highestIso.entryId));
        habits.push([`ISO ${num(kit.highestIso.iso)}`, `darkest shot: ${darkest}`]);
      }
      const source = `From the camera details on ${num(kit.withDetails)} of ${num(totals.blips)} blips.`;
      return {
        title: 'Your kit',
        alt: `Your kit: ${favourite[0]} ${took} ${habits.map(([v, l]) => `${l}: ${v}`).join('; ')}. ${source}`,
        html: pad(
          'teal',
          `<p class="kick">Your kit</p><h2 class="huge"${fit(favourite[0], favourite[0].length > 24 ? 44 : 65)}>${esc(favourite[0])}</h2><p class="lead">${took}</p>${cameras}<div class="stats">${habits.map(([v, l]) => figure(v, l)).join('')}</div><p class="meta gap">${source}</p>`,
          'kit',
        ),
      };
    }
    case 'weekday': {
      const days = stats.weekdays;
      if (!days?.length) throw new Error('Weekday card without weekdays');
      const best = days.reduce((a, d) => (d.averageViews > a.averageViews ? d : a));
      const usual = Math.round(totals.views / totals.blips);
      const up = usual > 0 ? Math.round((best.averageViews / usual - 1) * 100) : 0;
      const name = WEEKDAYS[best.day] ?? '';
      const lead = `${name} blips averaged ${count(best.averageViews, 'views')}${up > 0 ? `, ${up}% more than usual` : ''}.`;
      const bars = days.map(
        (d) =>
          `<div class="${d === best ? 'best' : ''}"><span>${(WEEKDAYS[d.day] ?? '').slice(0, 3)}</span><i style="width:${(d.averageViews / Math.max(1, best.averageViews)) * 100}%"></i><b>${num(d.averageViews)}</b></div>`,
      );
      return {
        title: 'Best day to blip',
        alt: `Best day to blip: ${name}. ${lead}`,
        html: pad(
          'mint',
          `<p class="kick">Best day to blip</p><h2 class="huge">${name}</h2><p class="lead">${lead}</p><div class="wd">${bars.join('')}</div>`,
        ),
      };
    }
    case 'fans': {
      const first = stats.fans[0]?.[0] ?? '';
      const followers = stats.followers
        ? `<p class="lead total"><b>${num(stats.followers)}</b><br>people follow ${esc(username)}</p>`
        : '';
      return {
        title: 'Biggest fans',
        alt: `Biggest fans, by comments: ${stats.fans.map(([n, c]) => `${n} (${num(c)})`).join(', ')}.${stats.followers ? ` ${num(stats.followers)} people follow ${username}.` : ''}`,
        html: pad(
          'comments',
          `<p class="kick">Biggest fans</p><h2${fit(first, 43, 30)}>${esc(first)} was always there</h2><p class="lead">Most comments left on these blips</p>${nameList(stats.fans)}${followers}`,
        ),
      };
    }
    case 'circle': {
      const circle = stats.circle;
      if (!circle) throw new Error('Circle card without a circle');
      const lead = 'of your biggest fans are people you follow back.';
      const of = `${circle.followed.length} of ${stats.fans.length}`;
      const group = (label: string, names: PlacedName[]): string =>
        names.length ? `<p class="kick">${label}</p>${nameList(names)}` : '';
      const named = (label: string, names: PlacedName[]): string =>
        names.length ? ` ${label}: ${list(names.map(([n]) => n))}.` : '';
      return {
        title: 'Your circle',
        alt: `Your circle: ${of} ${lead}${named('Followed', circle.followed)}${named('Not yet followed', circle.unfollowed)}`,
        html: pad(
          'hearts',
          `<p class="kick">Your circle</p><div class="big">${of}</div><p class="lead">${lead}</p>${group('You follow', circle.followed)}${group("You don't follow yet", circle.unfollowed)}`,
          'circle',
        ),
      };
    }
    case 'month': {
      const best = stats.months.find((m) => m.month === card.month);
      if (!best) throw new Error(`Month card for a month without blips: ${card.month}`);
      const lead = `${count(best.views, 'views')} from ${count(best.blips, 'blips')}.`;
      const bars = MONTH_LETTERS.map((_, i) => {
        const m = stats.months.find((x) => x.month === i + 1);
        const height = m ? (m.views / Math.max(1, best.views)) * 100 : 0;
        return `<div class="${m === best ? 'best' : ''}" style="height:${height}%"></div>`;
      });
      return {
        title: 'Biggest month',
        alt: `Biggest month: ${monthName(card.month)}. ${lead}`,
        html: pad(
          'views',
          `<p class="kick">Biggest month</p><h2 class="huge">${monthName(card.month)}</h2><p class="lead">${lead}</p><div class="months">${bars.join('')}</div>${monthLetters}`,
        ),
      };
    }
    case 'words': {
      const words = stats.words;
      if (!words?.top.length) throw new Error('Words card without words');
      const most = words.top[0]?.[1] ?? 0;
      const least = words.top.at(-1)?.[1] ?? 0;
      const size = (n: number): number =>
        Math.round(26 + ((n - least) / Math.max(1, most - least)) * 58);
      const sized = ([word, n]: [string, number]): string =>
        fit(word, size(n)) || ` style="font-size:${size(n)}px"`;
      const lead = words.total
        ? `You wrote ${count(words.total, 'words')} in your descriptions. These came up most.`
        : 'The words that came up most.';
      const longest = words.longest
        ? `${titleOf(entry(words.longest.entryId))}: ${count(words.longest.words, 'words')}`
        : '';
      const cloud = words.top.map((w) => `<span${sized(w)}>${esc(w[0])}</span>`);
      return {
        title: 'Your year in words',
        alt: `Your year in words. ${lead} ${words.top.map(([w]) => w).join(', ')}.${longest ? ` Longest write-up: ${longest}.` : ''}`,
        html: pad(
          'cream',
          `<p class="kick">Your year in words</p><p class="lead">${lead}</p><div class="cloud">${cloud.join('')}</div>${longest ? `<p class="kick rule">Longest write-up</p><p class="lead">${esc(longest)}</p>` : ''}`,
          'light',
        ),
      };
    }
    case 'teaser': {
      const shown = entry(card.entryId);
      return {
        title: 'And finally',
        alt: 'And finally, the blip of the year is…',
        html: section(
          'ink',
          `${photo(shown.imageUrl, 'main', ' class="blurred"')}<div class="pad centred"><p class="kick accent">And finally</p><h2 class="huge">The blip of the year is…</h2></div>`,
          'dark',
        ),
      };
    }
    case 'blip-of-the-year': {
      const shown = entry(card.entryId);
      const also = card.alsoWon.length
        ? `: also the ${list(card.alsoWon.map((m) => AWARDS[m].won))}`
        : '';
      const figures = (['views', 'stars', 'hearts', 'comments'] as const).map(
        (m) => `<span><b>${num(shown[m])}</b>${shown[m] === 1 ? m.replace(/s$/, '') : m}</span>`,
      );
      return {
        title: 'Blip of the year',
        alt: `Blip of the year${also}: ${titleOf(shown)}, ${longDay(shown.date)}. ${(['views', 'stars', 'hearts', 'comments'] as const).map((m) => count(shown[m], m)).join(', ')}.`,
        html: section(
          'score',
          `<div class="photo" ${blipLink(shown)}>${photo(shown.imageUrl, 'main')}</div><div class="cap winner"><p class="kick">Blip of the year${also}</p>${heading(shown)}<p class="meta">${longDay(shown.date)}</p><div class="srow">${figures.join('')}</div></div>`,
        ),
      };
    }
    case 'top-blips': {
      const winners = card.blips.map(({ entryId, won }) => {
        const shown = entry(entryId);
        const labels = list(won.map((m) => AWARDS[m].won));
        return {
          shown,
          labels: labels.charAt(0).toUpperCase() + labels.slice(1),
          figures: won.map((m) => count(shown[m], m)).join(' · '),
        };
      });
      const figures = winners.map(
        (w) =>
          `<figure ${blipLink(w.shown)}>${photo(w.shown.imageUrl, 'main')}<figcaption><span>${w.labels}</span><b>${esc(titleOf(w.shown))}</b>${w.figures}</figcaption></figure>`,
      );
      const all: [number, string][] = [
        [totals.blips, 'blips'],
        [totals.views, 'views'],
        [totals.stars, 'stars'],
        [totals.comments, 'comments'],
      ];
      const headline = `${year} on Blipfoto - Wrapped`;
      return {
        title: 'Top blips',
        alt: `${headline}. Your top blips: ${winners.map((w) => `${w.labels}, ${titleOf(w.shown)}, ${w.figures}`).join('; ')}. In all: ${all.map(([n, l]) => count(n, l)).join(', ')}.`,
        html: pad(
          'slate',
          `<p class="kick accent">${headline}</p><h2>Your top blips</h2><div class="tops n${winners.length}">${figures.join('')}</div><div class="srow">${all.map(([n, l]) => `<span><b>${num(n)}</b>${l}</span>`).join('')}</div>`,
          'dark closing',
        ),
      };
    }
    case 'blipfoto':
      return {
        title: 'Blipfoto',
        alt: `Save your life. Blipfoto, the daily photo journal. ${BLIPFOTO_URL}`,
        html: section(
          'blipfoto',
          `<div class="pad centred"><h2>Save your life</h2>${BLIPFOTO_LOGO.replace('<svg ', `<svg ${linkTo(BLIPFOTO_URL, 'Blipfoto')} `)}<p class="lead">The daily photo journal</p></div><p class="url" ${linkTo(BLIPFOTO_URL, 'Blipfoto')}>${BLIPFOTO_URL}</p>`,
          'dark ad',
        ),
      };
  }
}
