// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Screen 10: making a video of some cards, and playing it.

import { videoSeconds } from '@b-oss/b-wrap26-core';

import { cardUrl, videoUrl, type WrapStatus } from './api.js';
import { chooser } from './chooser.js';
import { button, esc, when } from './html.js';
import { progress, row, titled, type Local } from './parts.js';

export const videoMaking = (status: WrapStatus): boolean =>
  status.videoJob !== null && status.videoJob.state !== 'failed';

export const videoRefused = (refusal: NonNullable<WrapStatus['videoRefusal']>): string =>
  refusal.refused === 'made-today'
    ? `A video can be made once a day: next after ${when(refusal.again)}.`
    : `That is enough tries for today: try again after ${when(refusal.again)}.`;

const note = (status: WrapStatus): string =>
  status.videoRefusal ? `<p class="dim">${videoRefused(status.videoRefusal)}</p>` : '';

function player(status: WrapStatus): string {
  const { wrap, video } = status;
  if (!wrap || !video) return '';
  const src = esc(videoUrl(video.id));
  const poster = esc(cardUrl(wrap.id, video.cards[0] ?? 1));
  // `data-keep`: carried over when the page is redrawn, so that playing is not interrupted.
  return `<video class="player" data-keep="${esc(video.id)}" controls playsinline preload="metadata" poster="${poster}" src="${src}"></video>`;
}

function ready(status: WrapStatus, local: Local): string {
  const video = status.video;
  if (!video) return '';
  const save = `<a class="button go" href="${esc(videoUrl(video.id, 'download'))}" download="${esc(status.username)}-wrap-2026.mp4">Download</a>`;
  const share = local.canShareVideo
    ? button(local.videoFile === 'getting' ? 'Getting ready to share…' : 'Share', 'send-video', {
        disabled: local.videoFile !== 'ready' || local.busy !== null,
      })
    : '';
  const different = status.videoRefusal
    ? '<button disabled>Choose different cards</button>'
    : '<a class="button" href="#video-cards">Choose different cards</a>';
  return `${player(status)}${progress(local)}${row(save, share)}
<p class="dim">The video has no sound. You can add music in the app you post it to.</p>${row(different)}${note(status)}`;
}

function choose(status: WrapStatus, local: Local): string {
  const wrap = status.wrap;
  if (!wrap) return '';
  const count = local.chosen.size;
  const off = count === 0 || local.busy !== null || status.videoRefusal !== null;
  const length = count ? `About ${Math.round(videoSeconds(count))} seconds long.` : '';
  const replaces = status.video ? ' This replaces your current video.' : '';
  return `<p class="dim">One video is kept, and a new one can be made once a day.${replaces}</p>
${chooser(wrap.cards, local.chosen, (n) => cardUrl(wrap.id, n))}
<p>${length}</p><p class="dim">The video has no sound. You can add music in the app you post it to.</p>${note(status)}
${progress(local)}${row(button('Make video', 'make-video', { style: 'go', disabled: off }), status.video ? '<a class="button" href="#video">Cancel</a>' : '')}`;
}

const TROUBLE = {
  limit: 'Waiting for room to make it.',
  unreachable: "We're having trouble making videos just now. Trying again shortly.",
  renderer: "We're having trouble making videos just now. Trying again shortly.",
};

function making(status: WrapStatus): string {
  const job = status.videoJob;
  const waiting = job?.state === 'queued' ? `<p>${TROUBLE[job.resumeWhy ?? 'limit']}</p>` : '';
  return `<div class="progress busy"><b></b></div><p role="status">Making your video, usually a minute or two. You can close this page.</p>${waiting}`;
}

function failed(status: WrapStatus, local: Local): string {
  const off = local.busy !== null || status.videoRefusal !== null;
  const earlier = status.video
    ? `<h2>Your earlier video</h2>${player(status)}${row(`<a class="button" href="${esc(videoUrl(status.video.id, 'download'))}" download="${esc(status.username)}-wrap-2026.mp4">Download</a>`)}`
    : '';
  return `<div class="box warn"><p>Your video couldn't be made. Something went wrong on our side.</p></div>
${progress(local)}${row(button('Try again', 'retry-video', { style: 'go', disabled: off }), '<a class="button" href="#video-cards">Choose different cards</a>')}${note(status)}${earlier}`;
}

/** `choosing`: the member asked to pick cards, whatever there already is. */
export function videoScreen(status: WrapStatus, local: Local, choosing: boolean): string {
  const body = videoMaking(status)
    ? making(status)
    : choosing
      ? choose(status, local)
      : status.videoJob
        ? failed(status, local)
        : status.video
          ? ready(status, local)
          : choose(status, local);
  return `${titled('Video')}${body}`;
}
