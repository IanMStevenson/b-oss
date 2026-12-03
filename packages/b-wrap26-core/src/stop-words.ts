// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

/** Words too common to say anything about a year. */
export const STOP_WORDS: ReadonlySet<string> = new Set(
  `a about above actually after again against all almost also although always am an and
another any anything are aren't around as at back be because been before being below best
better between big bit bits both but by came can can't cannot cant come could couldn't
couple day decided did didn't didnt do does doesn't doing don't done dont down during each
else enough even ever every few first for from further get gets getting go going gone good
got great had hadn't has hasn't have haven't having he he'd he'll he's her here here's
hers herself him himself his how how's i i'd i'll i'm i've if im in interesting into is
isn't it it's its itself ive just know last left let's like little long look looked looks
lot lots made make many may maybe me might more most much must mustn't my myself need
needed needs new next no nor not nothing now of off often old on once one only onto or
other ought our ours ourselves out over own pretty probably put quite rather really right
said same saw say says see seem seems shall shan't she she'd she'll she's should shouldn't
so some something still such sure take than that that's thats the their theirs them
themselves then there there's theres these they they'd they'll they're they've thing
things think this those though thought three through time to today tomorrow too took two
under until up us usual usually very was wasn't way we we'd we'll we're we've well went
were weren't what what's when when's where where's which while who who's whom why why's
will with won't would wouldn't yesterday yet you you'd you'll you're you've your youre
yours yourself yourselves`.split(/\s+/),
);
