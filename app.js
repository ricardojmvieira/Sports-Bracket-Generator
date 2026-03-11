/**
 * Sports Bracket Generator
 *
 * Handles:
 *  - Tournament setup form (name, dates, team count)
 *  - Input validation (date logic, odd-team check)
 *  - Dynamic bracket generation
 *  - Per-match team names, dates, and scores (bonus features)
 *  - Winner advancement through rounds
 *  - LocalStorage persistence (bonus feature)
 */

'use strict';

// ─── Storage Key ──────────────────────────────────────────────────────────────
const STORAGE_KEY = 'sportsBracketGenerator_data';

// ─── Toast timeout handle ─────────────────────────────────────────────────────
let toastTimeoutId = null;

// ─── State ────────────────────────────────────────────────────────────────────
/** @type {{ name: string, startDate: string, endDate: string, teamCount: number, rounds: Round[] } | null} */
let bracketState = null;

/**
 * @typedef {{ id: string, team1: string, team2: string, date: string, score1: string, score2: string, winner: 0|1|2 }} Match
 * @typedef {{ label: string, matches: Match[] }} Round
 */

// ─── DOM References ───────────────────────────────────────────────────────────
const setupSection = document.getElementById('setup-section');
const bracketSection = document.getElementById('bracket-section');
const setupForm = document.getElementById('setup-form');
const resetBtn = document.getElementById('reset-btn');
const editSetupBtn = document.getElementById('edit-setup-btn');
const saveBtn = document.getElementById('save-btn');
const clearBtn = document.getElementById('clear-btn');

const tournamentNameInput = document.getElementById('tournament-name');
const startDateInput = document.getElementById('start-date');
const endDateInput = document.getElementById('end-date');
const teamCountInput = document.getElementById('team-count');

const dateWarning = document.getElementById('date-warning');
const dateWarningMsg = document.getElementById('date-warning-msg');
const teamsWarning = document.getElementById('teams-warning');

const bracketTitle = document.getElementById('bracket-title');
const bracketDates = document.getElementById('bracket-dates');
const bracketContainer = document.getElementById('bracket-container');

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Parse a date string in YYYY-MM-DD format and return a Date at noon UTC
 * to avoid timezone-shift issues.
 * @param {string} str
 * @returns {Date|null}
 */
function parseDate(str) {
  if (!str) return null;
  const parts = str.split('-');
  if (parts.length !== 3) return null;
  const [year, month, day] = parts.map(Number);
  if (isNaN(year) || isNaN(month) || isNaN(day)) return null;
  const d = new Date(Date.UTC(year, month - 1, day, 12));
  // Validate: reconstructing should match original parts
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() + 1 !== month ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return d;
}

/**
 * Format a Date to a human-readable string like "Jan 1, 2026".
 * @param {string} str  YYYY-MM-DD
 * @returns {string}
 */
function formatDate(str) {
  const d = parseDate(str);
  if (!d) return str;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * Generate a round label for a given round index and total rounds.
 * @param {number} roundIndex  0-based index
 * @param {number} totalRounds
 * @returns {string}
 */
function getRoundLabel(roundIndex, totalRounds) {
  const roundsFromEnd = totalRounds - 1 - roundIndex;
  if (roundsFromEnd === 0) return 'Final';
  if (roundsFromEnd === 1) return 'Semi-Finals';
  if (roundsFromEnd === 2) return 'Quarter-Finals';
  return `Round ${roundIndex + 1}`;
}

/**
 * Create an empty Match object.
 * @param {string} id
 * @returns {Match}
 */
function createMatch(id) {
  return { id, team1: '', team2: '', date: '', score1: '', score2: '', winner: 0 };
}

/**
 * Build initial rounds structure from team count.
 * @param {number} teamCount
 * @returns {Round[]}
 */
function buildRounds(teamCount) {
  const rounds = [];
  let count = teamCount;
  while (count >= 2) {
    rounds.push({ label: '', matches: [] });
    count = count / 2;
  }
  const totalRounds = rounds.length;
  for (let r = 0; r < totalRounds; r++) {
    rounds[r].label = getRoundLabel(r, totalRounds);
    const matchCount = teamCount / Math.pow(2, r + 1);
    for (let m = 0; m < matchCount; m++) {
      rounds[r].matches.push(createMatch(`r${r}_m${m}`));
    }
  }
  return rounds;
}

// ─── Validation ───────────────────────────────────────────────────────────────

/**
 * Validate the date inputs. Shows/hides the warning banner.
 * @returns {boolean} true if dates are valid
 */
function validateDates() {
  const startVal = startDateInput.value;
  const endVal = endDateInput.value;

  startDateInput.classList.remove('input-error');
  endDateInput.classList.remove('input-error');
  dateWarning.classList.add('hidden');
  dateWarningMsg.textContent = '';

  let valid = true;
  let message = '';

  const startDate = startVal ? parseDate(startVal) : null;
  const endDate = endVal ? parseDate(endVal) : null;

  if (startVal && !startDate) {
    message = 'The start date is invalid. Please enter a valid date.';
    startDateInput.classList.add('input-error');
    valid = false;
  } else if (endVal && !endDate) {
    message = 'The end date is invalid. Please enter a valid date.';
    endDateInput.classList.add('input-error');
    valid = false;
  } else if (startDate && endDate && endDate < startDate) {
    message = 'The end date must be on or after the start date.';
    endDateInput.classList.add('input-error');
    valid = false;
  }

  if (!valid) {
    dateWarningMsg.textContent = message;
    dateWarning.classList.remove('hidden');
  }

  return valid;
}

/**
 * Validate the team count input. Shows/hides the odd-team warning.
 * @returns {boolean} true if team count is valid
 */
function validateTeamCount() {
  const value = parseInt(teamCountInput.value, 10);
  teamCountInput.classList.remove('input-error');
  teamsWarning.classList.add('hidden');

  if (isNaN(value) || value < 2) {
    teamCountInput.classList.add('input-error');
    return false;
  }

  if (value % 2 !== 0) {
    teamCountInput.classList.add('input-error');
    teamsWarning.classList.remove('hidden');
    return false;
  }

  return true;
}

// ─── Rendering ────────────────────────────────────────────────────────────────

/**
 * Render the entire bracket from bracketState into #bracket-container.
 */
function renderBracket() {
  if (!bracketState) return;

  bracketTitle.textContent = bracketState.name;
  if (bracketState.startDate && bracketState.endDate) {
    bracketDates.textContent = `${formatDate(bracketState.startDate)} – ${formatDate(bracketState.endDate)}`;
  } else if (bracketState.startDate) {
    bracketDates.textContent = `Starts: ${formatDate(bracketState.startDate)}`;
  } else {
    bracketDates.textContent = '';
  }

  bracketContainer.innerHTML = '';

  const { rounds } = bracketState;

  rounds.forEach((round, roundIndex) => {
    // Round column
    const roundEl = document.createElement('div');
    roundEl.className = 'round';
    roundEl.dataset.round = roundIndex;

    const labelEl = document.createElement('div');
    labelEl.className = 'round-label';
    labelEl.textContent = round.label;
    roundEl.appendChild(labelEl);

    const matchesEl = document.createElement('div');
    matchesEl.className = 'round-matches';

    round.matches.forEach((match, matchIndex) => {
      const wrapper = document.createElement('div');
      wrapper.className = 'match-wrapper';

      const card = buildMatchCard(match, roundIndex, matchIndex);
      wrapper.appendChild(card);
      matchesEl.appendChild(wrapper);
    });

    roundEl.appendChild(matchesEl);
    bracketContainer.appendChild(roundEl);

    // Connector column (between rounds, not after the last)
    if (roundIndex < rounds.length - 1) {
      const connectorCol = buildConnectorCol(round.matches.length);
      bracketContainer.appendChild(connectorCol);
    }
  });

  // Champion display
  const lastRound = rounds[rounds.length - 1];
  const finalMatch = lastRound ? lastRound.matches[0] : null;
  if (finalMatch) {
    const champDiv = buildChampionCard(finalMatch);
    bracketContainer.appendChild(champDiv);
  }
}

/**
 * Build the connector column element between two rounds.
 * @param {number} matchCount  number of matches in the left round
 * @returns {HTMLElement}
 */
function buildConnectorCol(matchCount) {
  const col = document.createElement('div');
  col.className = 'connector-col';

  const pairCount = matchCount / 2;
  for (let i = 0; i < pairCount; i++) {
    const pair = document.createElement('div');
    pair.className = 'connector-pair';
    col.appendChild(pair);
  }

  return col;
}

/**
 * Build the champion card shown after the final round.
 * @param {Match} finalMatch
 * @returns {HTMLElement}
 */
function buildChampionCard(finalMatch) {
  const champRound = document.createElement('div');
  champRound.className = 'round';

  const labelEl = document.createElement('div');
  labelEl.className = 'round-label';
  labelEl.textContent = 'Champion';
  champRound.appendChild(labelEl);

  const matchesEl = document.createElement('div');
  matchesEl.className = 'round-matches';

  const wrapper = document.createElement('div');
  wrapper.className = 'match-wrapper';

  const card = document.createElement('div');
  card.className = 'champion-card';

  const trophy = document.createElement('span');
  trophy.className = 'champion-trophy';
  trophy.textContent = '🏆';

  const champLabel = document.createElement('div');
  champLabel.className = 'champion-label';
  champLabel.textContent = 'Tournament Winner';

  const champName = document.createElement('div');
  champName.className = 'champion-name';
  champName.id = 'champion-name';

  let winnerName = '';
  if (finalMatch.winner === 1) winnerName = finalMatch.team1 || 'Team 1';
  else if (finalMatch.winner === 2) winnerName = finalMatch.team2 || 'Team 2';
  champName.textContent = winnerName || '—';

  card.appendChild(trophy);
  card.appendChild(champLabel);
  card.appendChild(champName);
  wrapper.appendChild(card);
  matchesEl.appendChild(wrapper);
  champRound.appendChild(matchesEl);

  return champRound;
}

/**
 * Build a single match card element.
 * @param {Match} match
 * @param {number} roundIndex
 * @param {number} matchIndex
 * @returns {HTMLElement}
 */
function buildMatchCard(match, roundIndex, matchIndex) {
  const card = document.createElement('div');
  card.className = 'match-card';
  card.id = `match-card-${match.id}`;

  // Match date row
  const dateRow = document.createElement('div');
  dateRow.className = 'match-date-row';

  const dateInput = document.createElement('input');
  dateInput.type = 'date';
  dateInput.className = 'match-date-input';
  dateInput.value = match.date;
  dateInput.placeholder = 'Match date';
  dateInput.setAttribute('aria-label', `Date for match in round ${roundIndex + 1}, game ${matchIndex + 1}`);
  dateInput.addEventListener('change', () => {
    match.date = dateInput.value;
  });
  dateRow.appendChild(dateInput);
  card.appendChild(dateRow);

  // Team 1 row
  card.appendChild(buildTeamRow(match, 1, roundIndex, matchIndex));

  // Divider
  const hr = document.createElement('hr');
  hr.className = 'match-divider';
  card.appendChild(hr);

  // Team 2 row
  card.appendChild(buildTeamRow(match, 2, roundIndex, matchIndex));

  return card;
}

/**
 * Build a team row (name input, score input, winner button).
 * @param {Match} match
 * @param {1|2} teamNum
 * @param {number} roundIndex
 * @param {number} matchIndex
 * @returns {HTMLElement}
 */
function buildTeamRow(match, teamNum, roundIndex, matchIndex) {
  const row = document.createElement('div');
  row.className = 'team-row' + (match.winner === teamNum ? ' winner' : '');
  row.id = `team-row-${match.id}-${teamNum}`;

  const seed = document.createElement('span');
  seed.className = 'team-seed';
  seed.textContent = teamNum;
  row.appendChild(seed);

  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.className = 'team-name-input';
  nameInput.value = teamNum === 1 ? match.team1 : match.team2;
  nameInput.placeholder = `Team ${teamNum}`;
  nameInput.maxLength = 40;
  nameInput.setAttribute(
    'aria-label',
    `Team ${teamNum} name for round ${roundIndex + 1}, game ${matchIndex + 1}`
  );
  nameInput.addEventListener('input', () => {
    if (teamNum === 1) {
      match.team1 = nameInput.value;
    } else {
      match.team2 = nameInput.value;
    }
    // If this team is marked as winner in a subsequent round, update name there too
    propagateWinnerName(match, roundIndex);
  });
  row.appendChild(nameInput);

  const scoreInput = document.createElement('input');
  scoreInput.type = 'number';
  scoreInput.className = 'team-score-input';
  scoreInput.value = teamNum === 1 ? match.score1 : match.score2;
  scoreInput.placeholder = '—';
  scoreInput.min = 0;
  scoreInput.setAttribute(
    'aria-label',
    `Score for team ${teamNum} in round ${roundIndex + 1}, game ${matchIndex + 1}`
  );
  scoreInput.addEventListener('input', () => {
    if (teamNum === 1) {
      match.score1 = scoreInput.value;
    } else {
      match.score2 = scoreInput.value;
    }
  });
  row.appendChild(scoreInput);

  const winBtn = document.createElement('button');
  winBtn.className = 'winner-btn' + (match.winner === teamNum ? ' active' : '');
  winBtn.textContent = '✓';
  winBtn.type = 'button';
  winBtn.title = `Mark Team ${teamNum} as winner`;
  winBtn.setAttribute(
    'aria-label',
    `Mark team ${teamNum} as winner of round ${roundIndex + 1}, game ${matchIndex + 1}`
  );
  winBtn.addEventListener('click', () => {
    handleWinnerClick(match, teamNum, roundIndex, matchIndex);
  });
  row.appendChild(winBtn);

  return row;
}

// ─── Winner Logic ─────────────────────────────────────────────────────────────

/**
 * Handle clicking the winner button for a team in a match.
 * Advances the winner name to the next round's corresponding slot.
 * @param {Match} match
 * @param {1|2} teamNum
 * @param {number} roundIndex
 * @param {number} matchIndex
 */
function handleWinnerClick(match, teamNum, roundIndex, matchIndex) {
  // Toggle off if clicking the already-selected winner
  const newWinner = match.winner === teamNum ? 0 : teamNum;
  match.winner = newWinner;

  // Advance winner name to next round
  propagateWinnerName(match, roundIndex);
  // Re-render only this card and the champion display efficiently
  refreshMatchCard(match, roundIndex, matchIndex);
  refreshChampionName();
}

/**
 * After a winner is set (or changed) in a match, write the winner's name
 * into the corresponding slot in the next round.
 * @param {Match} match
 * @param {number} roundIndex
 */
function propagateWinnerName(match, roundIndex) {
  const { rounds } = bracketState;
  if (roundIndex + 1 >= rounds.length) return;

  const nextRound = rounds[roundIndex + 1];
  const nextMatchIndex = Math.floor(
    rounds[roundIndex].matches.indexOf(match) / 2
  );
  if (nextMatchIndex < 0 || nextMatchIndex >= nextRound.matches.length) return;

  const nextMatch = nextRound.matches[nextMatchIndex];
  const matchLocalIndex = rounds[roundIndex].matches.indexOf(match) % 2;

  const winnerName =
    match.winner === 1
      ? match.team1
      : match.winner === 2
      ? match.team2
      : '';

  if (matchLocalIndex === 0) {
    nextMatch.team1 = winnerName;
  } else {
    nextMatch.team2 = winnerName;
  }

  // Recursively update subsequent rounds if the next match also has a winner
  propagateWinnerName(nextMatch, roundIndex + 1);

  // Re-render next match card if it exists in DOM
  const nextMatchCardId = `match-card-${nextMatch.id}`;
  const existingCard = document.getElementById(nextMatchCardId);
  if (existingCard) {
    const newCard = buildMatchCard(nextMatch, roundIndex + 1, nextMatchIndex);
    existingCard.replaceWith(newCard);
  }
}

/**
 * Replace a match card in the DOM with a freshly-built one.
 * @param {Match} match
 * @param {number} roundIndex
 * @param {number} matchIndex
 */
function refreshMatchCard(match, roundIndex, matchIndex) {
  const existingCard = document.getElementById(`match-card-${match.id}`);
  if (!existingCard) return;
  const newCard = buildMatchCard(match, roundIndex, matchIndex);
  existingCard.replaceWith(newCard);
}

/**
 * Update the champion name display based on the final match state.
 */
function refreshChampionName() {
  const champEl = document.getElementById('champion-name');
  if (!champEl || !bracketState) return;
  const rounds = bracketState.rounds;
  const finalMatch = rounds[rounds.length - 1]?.matches[0];
  if (!finalMatch) return;

  let winnerName = '';
  if (finalMatch.winner === 1) winnerName = finalMatch.team1 || 'Team 1';
  else if (finalMatch.winner === 2) winnerName = finalMatch.team2 || 'Team 2';
  champEl.textContent = winnerName || '—';
}

// ─── Persistence ──────────────────────────────────────────────────────────────

/**
 * Save current bracketState to localStorage.
 */
function saveToStorage() {
  if (!bracketState) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(bracketState));
    showToast('Progress saved!');
  } catch (e) {
    showToast('Could not save – storage may be full.', true);
  }
}

/**
 * Load bracketState from localStorage. Returns null if nothing saved.
 * @returns {object|null}
 */
function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

/**
 * Remove saved data from localStorage.
 */
function clearStorage() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (e) {
    // ignore
  }
}

/**
 * Show a brief toast notification.
 * @param {string} message
 * @param {boolean} [isError]
 */
function showToast(message, isError = false) {
  let toast = document.getElementById('toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    toast.style.cssText = [
      'position:fixed',
      'bottom:1.5rem',
      'left:50%',
      'transform:translateX(-50%)',
      'background:#0f172a',
      'border:1px solid #334155',
      'border-radius:8px',
      'color:#e2e8f0',
      'font-size:0.875rem',
      'padding:0.6rem 1.2rem',
      'box-shadow:0 8px 32px rgba(0,0,0,0.5)',
      'z-index:9999',
      'transition:opacity 0.4s',
    ].join(';');
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.style.borderColor = isError ? '#f87171' : '#0ea5e9';
  toast.style.opacity = '1';
  clearTimeout(toastTimeoutId);
  toastTimeoutId = setTimeout(() => {
    toast.style.opacity = '0';
  }, 2500);
}

// ─── Show / Hide sections ─────────────────────────────────────────────────────

function showBracket() {
  setupSection.classList.add('hidden');
  bracketSection.classList.remove('hidden');
}

function showSetup() {
  bracketSection.classList.add('hidden');
  setupSection.classList.remove('hidden');
}

// ─── Event Listeners ──────────────────────────────────────────────────────────

// Live validation as user types
startDateInput.addEventListener('blur', validateDates);
endDateInput.addEventListener('blur', validateDates);
teamCountInput.addEventListener('blur', validateTeamCount);

// Form submit
setupForm.addEventListener('submit', (e) => {
  e.preventDefault();

  const datesOk = validateDates();
  const teamsOk = validateTeamCount();

  if (!datesOk || !teamsOk) return;

  const teamCount = parseInt(teamCountInput.value, 10);

  bracketState = {
    name: tournamentNameInput.value.trim() || 'My Tournament',
    startDate: startDateInput.value,
    endDate: endDateInput.value,
    teamCount,
    rounds: buildRounds(teamCount),
  };

  renderBracket();
  showBracket();
});

// Reset form
resetBtn.addEventListener('click', () => {
  setupForm.reset();
  dateWarning.classList.add('hidden');
  teamsWarning.classList.add('hidden');
  startDateInput.classList.remove('input-error');
  endDateInput.classList.remove('input-error');
  teamCountInput.classList.remove('input-error');
});

// Edit setup (go back to form)
editSetupBtn.addEventListener('click', () => {
  showSetup();
});

// Save
saveBtn.addEventListener('click', () => {
  saveToStorage();
});

// Clear saved data
clearBtn.addEventListener('click', () => {
  if (window.confirm('Clear all saved data for this tournament?')) {
    clearStorage();
    bracketState = null;
    bracketContainer.innerHTML = '';
    showSetup();
    showToast('Saved data cleared.');
  }
});

// ─── Init ─────────────────────────────────────────────────────────────────────

(function init() {
  const saved = loadFromStorage();
  if (saved && saved.name && saved.rounds && saved.rounds.length > 0) {
    bracketState = saved;
    // Re-populate the setup form
    tournamentNameInput.value = saved.name || '';
    startDateInput.value = saved.startDate || '';
    endDateInput.value = saved.endDate || '';
    teamCountInput.value = saved.teamCount || '';
    renderBracket();
    showBracket();
  }
})();
