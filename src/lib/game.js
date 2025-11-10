export const CHOICES = [
{ id: 'rock', label: 'Rock', emoji: '🪨' },
{ id: 'paper', label: 'Paper', emoji: '📄' },
{ id: 'scissors', label: 'Scissors', emoji: '✂️' },
];


export function pickCPU() {
const i = Math.floor(Math.random() * CHOICES.length);
return CHOICES[i].id;
}


export function decide(player, cpu) {
if (player === cpu) return 'draw';
if (
(player === 'rock' && cpu === 'scissors') ||
(player === 'paper' && cpu === 'rock') ||
(player === 'scissors' && cpu === 'paper')
) return 'win';
return 'lose';
}