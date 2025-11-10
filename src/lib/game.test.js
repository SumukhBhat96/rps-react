import { describe, it, expect } from 'vitest';
import { decide } from './game';


describe('decide()', () => {
it('rock beats scissors', () => {
expect(decide('rock', 'scissors')).toBe('win');
expect(decide('scissors', 'rock')).toBe('lose');
});
it('paper beats rock', () => {
expect(decide('paper', 'rock')).toBe('win');
expect(decide('rock', 'paper')).toBe('lose');
});
it('scissors beats paper', () => {
expect(decide('scissors', 'paper')).toBe('win');
expect(decide('paper', 'scissors')).toBe('lose');
});
it('same picks draw', () => {
expect(decide('rock', 'rock')).toBe('draw');
expect(decide('paper', 'paper')).toBe('draw');
expect(decide('scissors', 'scissors')).toBe('draw');
});


// table-driven completeness check across all pairs
const choices = ['rock','paper','scissors'];
const table = {
rock: { rock: 'draw', paper: 'lose', scissors: 'win' },
paper: { rock: 'win', paper: 'draw', scissors: 'lose' },
scissors: { rock: 'lose', paper: 'win', scissors: 'draw' },
};
choices.forEach(p => {
choices.forEach(c => {
it(`${p} vs ${c}`, () => {
expect(decide(p, c)).toBe(table[p][c]);
});
});
});
});