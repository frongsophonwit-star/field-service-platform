import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ROSTER_SHIFT_TIMES,
  computeShiftRangeMinutes,
  formatRosterShiftTimeRange,
  isOvernightShiftRange,
  resolveRosterShiftTimeRange,
} from './shiftOtLogic';

test('resolveRosterShiftTimeRange provides default times for legacy shifts without startTime/endTime', () => {
  const morning = resolveRosterShiftTimeRange('M');
  assert.equal(morning.startTime, '08:30');
  assert.equal(morning.endTime, '17:30');
  assert.equal(morning.isOvernight, false);
  assert.equal(morning.durationMinutes, 540);
  assert.equal(morning.isCustom, false);

  const night = resolveRosterShiftTimeRange('B1');
  assert.equal(night.startTime, '22:00');
  assert.equal(night.endTime, '07:00');
  assert.equal(night.isOvernight, true);
  assert.equal(night.durationMinutes, 540);

  const dayOff = resolveRosterShiftTimeRange('O');
  assert.equal(dayOff.startTime, undefined);
  assert.equal(dayOff.endTime, undefined);
  assert.equal(dayOff.durationMinutes, 0);
  assert.equal(dayOff.label, '-');
});

test('isOvernightShiftRange and computeShiftRangeMinutes support custom overnight shifts', () => {
  assert.equal(isOvernightShiftRange('08:30', '17:30'), false);
  assert.equal(isOvernightShiftRange('22:00', '07:00'), true);
  assert.equal(isOvernightShiftRange('23:30', '08:00'), true);
  assert.equal(computeShiftRangeMinutes('23:30', '08:00'), 510);

  const customOvernight = resolveRosterShiftTimeRange('A1', {
    startTime: '21:00',
    endTime: '06:00',
  });
  assert.equal(customOvernight.startTime, '21:00');
  assert.equal(customOvernight.endTime, '06:00');
  assert.equal(customOvernight.isOvernight, true);
  assert.equal(customOvernight.isCustom, true);
  assert.equal(customOvernight.durationMinutes, 540);
  assert.match(formatRosterShiftTimeRange('21:00', '06:00'), /ข้ามคืน/);
  assert.equal(DEFAULT_ROSTER_SHIFT_TIMES.M.startTime, '08:30');
});
