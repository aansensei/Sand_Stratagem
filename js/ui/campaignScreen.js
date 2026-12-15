// Campaign scroll (chapters and their battles) and the briefing shown before a battle.

import { CAMPAIGN_CHAPTERS, CAMPAIGN_STAGES } from '../data/campaign.js';
import { earnedSeals, isUnlocked } from '../core/progress.js';
import { t } from '../core/i18n.js';
import { reservePolicy } from '../sim/reserves.js';

const UNLOCK_NOTES = { 2: 'campaign.unlock.ram_decoy', 3: 'campaign.unlock.cav_ambush', 5: 'campaign.unlock.songs_siege' };

const sealMarks = (seals) =>
  `<span class="seal-row">${seals.map((on) => `<svg class="seal-pip${on ? ' on' : ''}" viewBox="0 0 32 32" aria-hidden="true"><use href="#seal"/></svg>`).join('')}</span>`;

export function renderCampaign(container, progress, { onPick, onReset }) {
  const cleared = CAMPAIGN_STAGES.filter((s) => progress.records[s.id]?.cleared).length;
  const seals = CAMPAIGN_STAGES.reduce((sum, s) => sum + earnedSeals(progress, s.id).filter(Boolean).length, 0);

  container.innerHTML = `
    <div class="camp-head">
      <div>
        <div class="stat-label">${t('campaign.progress_label')}</div>
        <strong>${cleared} / ${CAMPAIGN_STAGES.length} · ${t('campaign.seals_count', { count: seals, total: CAMPAIGN_STAGES.length * 3 })}</strong>
      </div>
      <button class="ink-btn chu" data-reset>${t('campaign.reset_btn')}</button>
    </div>
    ${CAMPAIGN_CHAPTERS.map(
      (chapter) => `
      <section class="camp-chapter">
        <h3 class="camp-chapter-title">${t(chapter.titleKey)}</h3>
        <p class="small-note">${t(chapter.descKey)}</p>
        <div class="camp-grid">
          ${CAMPAIGN_STAGES.filter((s) => s.campaign.chapter === chapter.id)
            .map((s) => {
              const open = isUnlocked(progress, s.id);
              const done = Boolean(progress.records[s.id]?.cleared);
              const state = done ? 'cleared' : open ? 'open' : 'locked';
              const boss = s.id === chapter.bossStageId ? ' boss' : '';
              return `
              <button class="camp-node ${state}${boss}" data-stage="${s.id}"${open ? '' : ' disabled'}>
                <span class="camp-status">${t(`campaign.status.${state}`)}</span>
                <span class="camp-name">${t(s.nameKey)}</span>
                <span class="camp-sub">${t(s.subtitleKey)}</span>
                ${sealMarks(earnedSeals(progress, s.id))}
              </button>`;
            })
            .join('')}
        </div>
      </section>`
    ).join('')}`;

  container.querySelector('[data-reset]').addEventListener('click', onReset);
  const nextStage = CAMPAIGN_STAGES.find((stage) => isUnlocked(progress, stage.id) && !progress.records[stage.id]?.cleared) || CAMPAIGN_STAGES.at(-1);
  const next = document.createElement('button'); next.className = 'cta-brush simple-primary';
  next.textContent = `${t('simple.next')}: ${t(nextStage.nameKey)}`;
  next.addEventListener('click', () => onPick(nextStage.id)); container.prepend(next);
  const advanced = document.createElement('details'); advanced.className = 'advanced-drawer';
  const summary = document.createElement('summary'); summary.textContent = t('simple.advanced'); advanced.append(summary);
  for (const chapter of [...container.querySelectorAll('.camp-chapter')]) advanced.append(chapter);
  advanced.append(container.querySelector('[data-reset]')); container.append(advanced);
  container.querySelectorAll('[data-stage]').forEach((node) => node.addEventListener('click', () => onPick(node.dataset.stage)));
}

export function renderBriefing(container, stage, progress) {
  const { commanderKey, mechanics, seal3, order, objective } = stage.campaign;
  const objType = objective?.type || 'TAKE_TENT';
  const seals = earnedSeals(progress, stage.id);
  const goals = [t('seal.1.desc'), t('seal.2.desc'), t(seal3.descKey)];
  const objectiveBox = `<div class="doctrine-reveal">
    <div class="stat-label">${t('objective.label')}</div>
    <strong>${t(`objective.${objType}.title`)}</strong>
    <p>${t(`objective.${objType}.desc`)}</p>
  </div>`;
  const commander = commanderKey
    ? `<div class="doctrine-reveal">
        <div class="stat-label">${t('campaign.brief.commander')}</div>
        <strong>${t(commanderKey)}</strong>
        <p>${t(commanderKey.replace(/\.name$/, '.style'))}</p>
      </div>`
    : '';
  const fields = [...new Set(mechanics.filter((m) => m.type !== 'REINFORCEMENTS').map((m) => m.type))]
    .map((type) => `<p class="small-note"><strong>${t(`mechanic.${type}.name`)}.</strong> ${t(`mechanic.${type}.desc`)}</p>`)
    .join('');

  container.innerHTML = `
    <div class="camp-sub">${t(stage.subtitleKey)}</div>
    <h2 class="dialog-title" id="briefing-title">${t(stage.nameKey)}</h2>
    ${objectiveBox}
    <details class="advanced-drawer"><summary>${t('simple.advanced')}</summary>
    <p>${t(stage.briefKey)}</p>
    <p class="small-note">${t('reserve.brief', reservePolicy(stage))}</p>
    ${UNLOCK_NOTES[order] ? `<p class="camp-unlock">${t(UNLOCK_NOTES[order])}</p>` : ''}
    ${commander}
    ${fields}
    <ul class="seal-goals">
      ${goals.map((goal, i) => `<li class="${seals[i] ? 'on' : ''}">${sealMarks([seals[i]])}<span>${goal}</span></li>`).join('')}
    </ul></details>`;
}
