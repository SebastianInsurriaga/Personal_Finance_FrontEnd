import test from 'node:test';
import assert from 'node:assert/strict';
import { getMonthlyAutomaticFixedExpenses, removeExpiredFixedExpenses, summarizeFinances } from './financeUtils.js';

test('counts weekly automatic expenses by the weeks that have actually occurred in the month up to the selected date', () => {
  const fixedExpenses = [
    {
      id: 'weekly-expense',
      active: true,
      automatic: true,
      type: 'Semanal',
      amount: 1000,
    },
  ];

  const result = getMonthlyAutomaticFixedExpenses(fixedExpenses, new Date('2026-07-11'));

  assert.equal(result, 1000);
});

test('excludes weekly savings from net-worth deductions while keeping them in automatic expense totals', () => {
  const fixedExpenses = [
    { id: 'weekly-expense', active: true, automatic: true, type: 'Semanal', amount: 100 },
    { id: 'weekly-savings', active: true, automatic: true, type: 'Semanal', amount: 200, isSavings: true },
  ];

  const date = new Date('2026-07-11');

  assert.equal(getMonthlyAutomaticFixedExpenses(fixedExpenses, date), 300);
  assert.equal(getMonthlyAutomaticFixedExpenses(fixedExpenses, date, { excludeSavings: true }), 100);
});

test('does not subtract automatic weekly savings from net worth before the first sync', () => {
  const state = {
    settings: { weeklyBudget: 5000, monthlySavingsGoal: 8000, currentNetWorth: 10000 },
    fixedExpenses: [
      { id: 'weekly-expense', active: true, automatic: true, type: 'Semanal', amount: 100 },
      { id: 'weekly-savings', active: true, automatic: true, type: 'Semanal', amount: 200, isSavings: true },
    ],
    movements: [],
    goals: [],
    investments: [],
  };

  const summary = summarizeFinances(state, new Date('2026-07-11'));

  assert.equal(summary.monthlyExpenses, 300);
  assert.equal(summary.netWorth, 9900);
});

test('keeps the weekly budget unchanged while weekly savings reduce the available amount', () => {
  const state = {
    settings: { weeklyBudget: 1000, monthlySavingsGoal: 0, currentNetWorth: 10000, lastNetWorthSyncDate: '2026-07-11' },
    fixedExpenses: [
      { id: 'weekly-expense', active: true, automatic: true, type: 'Semanal', amount: 100 },
      { id: 'weekly-savings', active: true, automatic: true, type: 'Semanal', amount: 200, isSavings: true },
    ],
    movements: [],
    goals: [],
    investments: [],
  };

  const summary = summarizeFinances(state, new Date('2026-07-11'));

  assert.equal(summary.weeklyBudget, 1000);
  assert.equal(summary.weeklyAvailable, 700);
});

test('does not count monthly fixed expenses before their due day', () => {
  const fixedExpenses = [
    { id: 'monthly-later', name: 'Coppel', active: true, automatic: true, type: 'Mensual', amount: 850, dayOfMonth: 15 },
  ];

  const result = getMonthlyAutomaticFixedExpenses(fixedExpenses, new Date('2026-07-11'));

  assert.equal(result, 0);
});

test('counts a temporary monthly expense only during its configured months', () => {
  const fixedExpenses = [
    { id: 'temporary-monthly', active: true, automatic: true, type: 'Mensual', amount: 75, dayOfMonth: 1, startDate: '2026-07-01', expiresAt: '2026-10-01' },
  ];

  assert.equal(getMonthlyAutomaticFixedExpenses(fixedExpenses, new Date('2026-09-15')), 75);
  assert.equal(getMonthlyAutomaticFixedExpenses(fixedExpenses, new Date('2026-10-15')), 0);
});

test('counts temporary weekly expenses from their start date for the configured weeks', () => {
  const fixedExpenses = [
    { id: 'temporary-weekly', active: true, automatic: true, type: 'Semanal', amount: 400, startDate: '2026-07-06', expiresAt: '2026-08-03' },
  ];

  assert.equal(getMonthlyAutomaticFixedExpenses(fixedExpenses, new Date('2026-07-31')), 400 * 4);
  assert.equal(getMonthlyAutomaticFixedExpenses(fixedExpenses, new Date('2026-08-10')), 0);
});

test('removes temporary fixed expenses when their expiration date arrives', () => {
  const fixedExpenses = [
    { id: 'active', active: true, type: 'Mensual', expiresAt: '2026-08-23' },
    { id: 'expired', active: true, type: 'Semanal', expiresAt: '2026-08-21' },
  ];

  assert.deepEqual(removeExpiredFixedExpenses(fixedExpenses, new Date('2026-08-22')).map(({ id }) => id), ['active']);
});

test('includes monthly automatic fixed expenses in monthly expense totals and savings', () => {
  const state = {
    settings: { weeklyBudget: 5000, monthlySavingsGoal: 8000, currentNetWorth: 0 },
    fixedExpenses: [
      { id: 'seguro', name: 'Seguro', active: true, automatic: true, type: 'Mensual', amount: 116, dayOfMonth: 1 },
      { id: 'gasolina', name: 'Gasolina', active: true, automatic: true, type: 'Semanal', amount: 400 },
    ],
    movements: [
      { id: 'income', type: 'Ingreso', amount: 4458, date: '2026-07-11', concept: 'Pago semanal', category: 'Salario' },
      { id: 'gas', type: 'Gasto', amount: 400, date: '2026-07-11', concept: 'Gasolina', category: 'Transporte' },
      { id: 'dlc', type: 'Gasto', amount: 409, date: '2026-07-11', concept: 'DLC', category: 'Entretenimiento' },
    ],
    goals: [],
    investments: [],
  };

  const summary = summarizeFinances(state, new Date('2026-07-11'));

  assert.equal(summary.monthlyExpenses, 116 + 400 + 409);
  assert.equal(summary.savingsThisMonth, 4458 - 116 - 400 - 409);
});

test('excludes opted-out expenses from the weekly budget but keeps them in monthly totals and savings', () => {
  const state = {
    settings: { weeklyBudget: 500, monthlySavingsGoal: 0, currentNetWorth: 0 },
    fixedExpenses: [],
    movements: [
      { id: 'income', type: 'Ingreso', amount: 1000, date: '2026-07-11', concept: 'Pago', category: 'Salario' },
      { id: 'excluded', type: 'Gasto', amount: 200, date: '2026-07-11', concept: 'Gasto fuera del presupuesto', category: 'Otros', excludeFromWeeklyBudget: true },
      { id: 'included', type: 'Gasto', amount: 100, date: '2026-07-11', concept: 'Gasto presupuestado', category: 'Otros' },
    ],
    goals: [],
    investments: [],
  };

  const summary = summarizeFinances(state, new Date('2026-07-11'));

  assert.equal(summary.weeklyExpenses, 100);
  assert.equal(summary.weeklyAvailable, 400);
  assert.equal(summary.monthlyExpenses, 300);
  assert.equal(summary.savingsThisMonth, 700);
});

test('reduces net worth when automatic fixed expenses have already become due and config was not synced yet', () => {
  const state = {
    settings: { weeklyBudget: 5000, monthlySavingsGoal: 8000, currentNetWorth: 10000 },
    fixedExpenses: [
      { id: 'seguro', name: 'Seguro', active: true, automatic: true, type: 'Mensual', amount: 116, dayOfMonth: 1 },
      { id: 'gasolina', name: 'Gasolina', active: true, automatic: true, type: 'Semanal', amount: 400 },
    ],
    movements: [],
    goals: [],
    investments: [],
  };

  const summary = summarizeFinances(state, new Date('2026-07-11'));

  assert.equal(summary.netWorth, 10000 - 516);
});

test('keeps currentNetWorth when config already synced with automatic fixed expenses', () => {
  const state = {
    settings: { weeklyBudget: 5000, monthlySavingsGoal: 8000, currentNetWorth: 9484, lastNetWorthSyncDate: '2026-07-11' },
    fixedExpenses: [
      { id: 'seguro', name: 'Seguro', active: true, automatic: true, type: 'Mensual', amount: 116, dayOfMonth: 1 },
      { id: 'gasolina', name: 'Gasolina', active: true, automatic: true, type: 'Semanal', amount: 400 },
    ],
    movements: [],
    goals: [],
    investments: [],
  };

  const summary = summarizeFinances(state, new Date('2026-07-11'));

  assert.equal(summary.netWorth, 9484);
});

test('prorates investment returns for the current month only', () => {
  const state = {
    settings: { weeklyBudget: 5000, monthlySavingsGoal: 8000, currentNetWorth: 0 },
    fixedExpenses: [],
    movements: [
      { id: 'income', type: 'Ingreso', amount: 1000, date: '2026-07-11', concept: 'Nomina', category: 'Nomina' },
    ],
    goals: [],
    investments: [
      { id: 'inv-1', name: 'Test', capital: 36500, annualRate: 12 },
    ],
  };

  const summary = summarizeFinances(state, new Date('2026-07-11'));
  const expectedMonthlyReturn = (36500 * 0.12 / 12) * (11 / 31);

  assert.equal(Math.round(summary.savingsThisMonth), Math.round(1000 + expectedMonthlyReturn));
});

test('last savings trend point matches savingsThisMonth for the selected month', () => {
  const state = {
    settings: { weeklyBudget: 10000, monthlySavingsGoal: 12400, currentNetWorth: 100000 },
    fixedExpenses: [
      { id: 'seguro', name: 'Seguro', active: true, automatic: true, type: 'Mensual', amount: 116, dayOfMonth: 1 },
      { id: 'gasolina', name: 'Gasolina', active: true, automatic: true, type: 'Semanal', amount: 400 },
    ],
    movements: [
      { id: 'income', type: 'Ingreso', amount: 4458, date: '2026-07-11', concept: 'Nomina', category: 'Nomina' },
      { id: 'gas', type: 'Gasto', amount: 400, date: '2026-07-11', concept: 'Gasolina', category: 'Transporte' },
      { id: 'dlc', type: 'Gasto', amount: 409, date: '2026-07-11', concept: 'DLC', category: 'Entretenimiento' },
    ],
    goals: [],
    investments: [
      { id: 'inv-1', name: 'PLATA', capital: 36286, annualRate: 10 },
      { id: 'inv-2', name: 'Mercado Pago', capital: 25000, annualRate: 12 },
      { id: 'inv-3', name: 'NU', capital: 25000, annualRate: 13 },
    ],
  };

  const date = new Date('2026-07-11');
  const summary = summarizeFinances(state, date);
  const trend = summary.savingsTrend;
  const lastPoint = trend[trend.length - 1];

  assert.equal(Math.round(lastPoint.ahorro), Math.round(summary.savingsThisMonth));
});

test('savings trend creates unique month labels when selected date is at month end', () => {
  const state = {
    settings: { weeklyBudget: 10000, monthlySavingsGoal: 12400, currentNetWorth: 100000 },
    fixedExpenses: [],
    movements: [],
    goals: [],
    investments: [],
  };

  const summary = summarizeFinances(state, new Date('2026-08-31'));

  assert.deepEqual(summary.savingsTrend.map((point) => point.month), ['mar', 'abr', 'may', 'jun', 'jul', 'ago']);
});

test('starts a brand-new month at zero when no movement has been recorded yet', () => {
  const state = {
    settings: { weeklyBudget: 5000, monthlySavingsGoal: 8000, currentNetWorth: 10000 },
    fixedExpenses: [
      { id: 'seguro', name: 'Seguro', active: true, automatic: true, type: 'Mensual', amount: 116, dayOfMonth: 1 },
      { id: 'gasolina', name: 'Gasolina', active: true, automatic: true, type: 'Semanal', amount: 400 },
      { id: 'amazon', name: 'Amazon sin anuncios', active: true, automatic: true, type: 'Mensual', amount: 50, dayOfMonth: 1 },
    ],
    movements: [
      { id: 'old-income', type: 'Ingreso', amount: 4458, date: '2026-08-28', concept: 'Pago nomina', category: 'Nomina' },
    ],
    goals: [],
    investments: [],
  };

  const summary = summarizeFinances(state, new Date('2026-09-01'));

  assert.equal(summary.savingsThisMonth, 0);
  assert.equal(summary.savingsTrend[summary.savingsTrend.length - 1].ahorro, 0);
});
