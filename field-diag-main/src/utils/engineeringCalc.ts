export interface CalculationOutput {
  formula: string;
  substitutedValues: string;
  results: Array<{ label: string; value: number; unit: string }>;
  warnings: string[];
  notes?: string;
}

function assertFinite(val: unknown, name: string): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    throw new Error(`ค่า ${name} ไม่ถูกต้องหรือไม่ครบถ้วน กรุณากรอกตัวเลขที่ถูกต้อง`);
  }
  return val;
}

function assertPositive(val: number, name: string, allowZero = false): number {
  if (allowZero ? val < 0 : val <= 0) {
    throw new Error(`ค่า ${name} ต้อง${allowZero ? 'ไม่ติดลบ (>= 0)' : 'มากกว่า 0'}`);
  }
  return val;
}

function round(val: number, decimals = 4): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

// ================= ELECTRICAL =================

export function calcOhmsLaw(params: {
  solveFor: 'V' | 'I' | 'R';
  voltage?: number;
  current?: number;
  resistance?: number;
}): CalculationOutput {
  const warnings: string[] = [];
  if (params.solveFor === 'V') {
    const I = assertFinite(params.current, 'กระแสไฟฟ้า (I)');
    const R = assertPositive(assertFinite(params.resistance, 'ความต้านทาน (R)'), 'ความต้านทาน (R)', true);
    const V = I * R;
    const P = V * I;
    return {
      formula: 'V = I × R, P = V × I',
      substitutedValues: `V = ${I} A × ${R} Ω`,
      results: [
        { label: 'แรงดันไฟฟ้า (Voltage, V)', value: round(V), unit: 'V' },
        { label: 'กำลังไฟฟ้าสูญเสีย (Power, P)', value: round(P), unit: 'W' },
      ],
      warnings,
    };
  }
  if (params.solveFor === 'I') {
    const V = assertFinite(params.voltage, 'แรงดันไฟฟ้า (V)');
    const R = assertPositive(assertFinite(params.resistance, 'ความต้านทาน (R)'), 'ความต้านทาน (R)', false);
    const I = V / R;
    const P = V * I;
    if (Math.abs(I) > 1000) {
      warnings.push('กระแสไฟฟ้าสูงเกิน 1,000 A กรุณาตรวจสอบพิกัดสายไฟและเบรกเกอร์');
    }
    return {
      formula: 'I = V / R, P = V × I',
      substitutedValues: `I = ${V} V / ${R} Ω`,
      results: [
        { label: 'กระแสไฟฟ้า (Current, I)', value: round(I), unit: 'A' },
        { label: 'กำลังไฟฟ้า (Power, P)', value: round(P), unit: 'W' },
      ],
      warnings,
    };
  }
  const V = assertFinite(params.voltage, 'แรงดันไฟฟ้า (V)');
  const I = assertFinite(params.current, 'กระแสไฟฟ้า (I)');
  if (I === 0) {
    throw new Error('ไม่สามารถหารด้วยศูนย์ได้: กระแสไฟฟ้า (I) ต้องไม่เท่ากับ 0');
  }
  const R = V / I;
  if (R < 0) {
    warnings.push('ความต้านทานคำนวณได้ติดลบ กรุณาตรวจสอบทิศทางแรงดันและกระแส');
  }
  return {
    formula: 'R = V / I',
    substitutedValues: `R = ${V} V / ${I} A`,
    results: [{ label: 'ความต้านทาน (Resistance, R)', value: round(R), unit: 'Ω' }],
    warnings,
  };
}

export function calcPowerPhase(params: {
  phase: 'single' | 'three';
  voltage: number;
  current: number;
  powerFactor: number;
}): CalculationOutput {
  const V = assertPositive(assertFinite(params.voltage, 'แรงดันไฟฟ้า (V)'), 'แรงดันไฟฟ้า (V)');
  const I = assertPositive(assertFinite(params.current, 'กระแสไฟฟ้า (I)'), 'กระแสไฟฟ้า (I)', true);
  const PF = assertFinite(params.powerFactor, 'Power Factor (cos φ)');
  if (PF <= 0 || PF > 1) {
    throw new Error('Power Factor (cos φ) ต้องอยู่ในช่วง 0.01 ถึง 1.00');
  }
  const warnings: string[] = [];
  if (PF < 0.85) {
    warnings.push('Power Factor ต่ำกว่า 0.85 อาจมีค่าปรับการไฟฟ้า ควรพิจารณาติดตั้ง Capacitor Bank');
  }
  const multiplier = params.phase === 'three' ? Math.sqrt(3) : 1;
  const S_VA = multiplier * V * I;
  const P_W = S_VA * PF;
  const Q_VAR = S_VA * Math.sqrt(Math.max(0, 1 - PF * PF));

  return {
    formula:
      params.phase === 'three'
        ? 'P = √3 × V_L × I_L × PF | S = √3 × V_L × I_L | Q = √(S² - P²)'
        : 'P = V × I × PF | S = V × I | Q = √(S² - P²)',
    substitutedValues:
      params.phase === 'three'
        ? `P = 1.7321 × ${V} V × ${I} A × ${PF}`
        : `P = ${V} V × ${I} A × ${PF}`,
    results: [
      { label: 'กำลังไฟฟ้าจริง (Active Power, P)', value: round(P_W / 1000, 3), unit: 'kW' },
      { label: 'กำลังไฟฟ้าจริง (Active Power, P)', value: round(P_W, 2), unit: 'W' },
      { label: 'กำลังไฟฟ้าปรากฏ (Apparent Power, S)', value: round(S_VA / 1000, 3), unit: 'kVA' },
      { label: 'กำลังไฟฟ้ารีแอกทีฟ (Reactive Power, Q)', value: round(Q_VAR / 1000, 3), unit: 'kVAR' },
    ],
    warnings,
  };
}

export function calcCurrentFromPower(params: {
  phase: 'single' | 'three';
  powerKw: number;
  voltage: number;
  powerFactor: number;
  efficiency?: number;
}): CalculationOutput {
  const P_kW = assertPositive(assertFinite(params.powerKw, 'กำลังไฟฟ้า (kW)'), 'กำลังไฟฟ้า (kW)');
  const V = assertPositive(assertFinite(params.voltage, 'แรงดันไฟฟ้า (V)'), 'แรงดันไฟฟ้า (V)');
  const PF = assertFinite(params.powerFactor, 'Power Factor');
  const eff = params.efficiency === undefined ? 1 : assertFinite(params.efficiency, 'ประสิทธิภาพ (η)');
  if (PF <= 0 || PF > 1) throw new Error('Power Factor ต้องอยู่ในช่วง 0.01 ถึง 1.00');
  if (eff <= 0 || eff > 1) throw new Error('ประสิทธิภาพ (η) ต้องอยู่ในช่วง 0.01 ถึง 1.00');

  const denom = (params.phase === 'three' ? Math.sqrt(3) : 1) * V * PF * eff;
  const I = (P_kW * 1000) / denom;
  const warnings: string[] = [];
  if (eff < 1) {
    warnings.push(`คำนวณโดยรวมประสิทธิภาพเครื่องจักร η = ${(eff * 100).toFixed(1)}%`);
  }
  return {
    formula:
      params.phase === 'three'
        ? 'I = (P_kW × 1000) / (√3 × V × PF × η)'
        : 'I = (P_kW × 1000) / (V × PF × η)',
    substitutedValues: `I = (${P_kW} × 1000) / (${params.phase === 'three' ? '1.7321 × ' : ''}${V} × ${PF} × ${eff})`,
    results: [
      { label: 'กระแสไฟฟ้าโหลดเต็มพิกัด (Full Load Current, I)', value: round(I, 2), unit: 'A' },
      { label: 'พิกัดเบรกเกอร์แนะนำเบื้องต้น (1.25× FLA)', value: round(I * 1.25, 2), unit: 'A' },
    ],
    warnings,
    notes: 'พิกัดเบรกเกอร์และขนาดสายไฟต้องตรวจสอบตามมาตรฐาน วสท. (EIT) และอุณหภูมิแวดล้อมหน้างานอีกครั้ง',
  };
}

export function calcVoltageDrop(params: {
  phase: 'single' | 'three';
  voltage: number;
  current: number;
  lengthMeters: number;
  crossSectionMm2: number;
  conductor: 'copper' | 'aluminum';
}): CalculationOutput {
  const V = assertPositive(assertFinite(params.voltage, 'แรงดันต้นทาง (V)'), 'แรงดันต้นทาง (V)');
  const I = assertPositive(assertFinite(params.current, 'กระแสไฟฟ้า (I)'), 'กระแสไฟฟ้า (I)', true);
  const L = assertPositive(assertFinite(params.lengthMeters, 'ความยาวสายทางเดียว (m)'), 'ความยาวสาย (m)');
  const A = assertPositive(assertFinite(params.crossSectionMm2, 'พื้นที่หน้าตัดสาย (mm²)'), 'พื้นที่หน้าตัดสาย (mm²)');

  // Resistivity at 70°C approx: Copper 0.0217 Ω·mm²/m, Aluminum 0.0354 Ω·mm²/m
  const rho = params.conductor === 'copper' ? 0.0217 : 0.0354;
  const k = params.phase === 'three' ? Math.sqrt(3) : 2;
  const R_line = (rho * L) / A;
  const Vd = k * I * R_line;
  const pctDrop = (Vd / V) * 100;
  const V_end = V - Vd;

  const warnings: string[] = [];
  if (pctDrop > 5) {
    warnings.push(`แรงดันตก ${round(pctDrop, 2)}% เกินเกณฑ์มาตรฐานทั่วไป (≤ 3% สายป้อน / ≤ 5% รวมทั้งหมด) ควรเพิ่มขนาดสายไฟ`);
  } else if (pctDrop > 3) {
    warnings.push(`แรงดันตก ${round(pctDrop, 2)}% เกินเกณฑ์ 3% สำหรับวงจรย่อย กรุณาตรวจสอบมาตรฐาน วสท.`);
  }

  return {
    formula:
      params.phase === 'three'
        ? 'Vd = √3 × I × (ρ × L / A), %Vd = (Vd / V) × 100'
        : 'Vd = 2 × I × (ρ × L / A), %Vd = (Vd / V) × 100',
    substitutedValues: `Vd = ${round(k, 4)} × ${I} A × (${rho} × ${L} m / ${A} mm²)`,
    results: [
      { label: 'แรงดันตกคร่อมสาย (Voltage Drop, Vd)', value: round(Vd, 3), unit: 'V' },
      { label: 'เปอร์เซ็นต์แรงดันตก (%Vd)', value: round(pctDrop, 2), unit: '%' },
      { label: 'แรงดันปลายสาย (Receiving Voltage)', value: round(V_end, 2), unit: 'V' },
      { label: 'ความต้านทานสายต่อเส้น (R)', value: round(R_line, 4), unit: 'Ω' },
    ],
    warnings,
    notes: `ใช้ค่าความต้านทานจำเพาะที่อุณหภูมิใช้งาน ~70°C (${params.conductor === 'copper' ? 'ทองแดง ρ=0.0217' : 'อลูมิเนียม ρ=0.0354'} Ω·mm²/m)`,
  };
}

export function calcPowerFactorCorrection(params: {
  activePowerKw: number;
  currentPf: number;
  targetPf: number;
}): CalculationOutput {
  const P = assertPositive(assertFinite(params.activePowerKw, 'กำลังไฟฟ้าจริง (kW)'), 'กำลังไฟฟ้าจริง (kW)');
  const pf1 = assertFinite(params.currentPf, 'PF เดิม');
  const pf2 = assertFinite(params.targetPf, 'PF เป้าหมาย');
  if (pf1 <= 0 || pf1 > 1 || pf2 <= 0 || pf2 > 1) {
    throw new Error('Power Factor ต้องอยู่ในช่วง 0.01 ถึง 1.00');
  }
  if (pf2 <= pf1) {
    throw new Error('PF เป้าหมายต้องสูงกว่า PF เดิม');
  }
  const phi1 = Math.acos(pf1);
  const phi2 = Math.acos(pf2);
  const Qc = P * (Math.tan(phi1) - Math.tan(phi2));
  const S1 = P / pf1;
  const S2 = P / pf2;

  return {
    formula: 'Q_c = P × (tan(cos⁻¹(PF₁)) - tan(cos⁻¹(PF₂)))',
    substitutedValues: `Q_c = ${P} × (tan(${round(phi1, 4)}) - tan(${round(phi2, 4)}))`,
    results: [
      { label: 'ขนาด Capacitor Bank ที่ต้องติดตั้ง (Q_c)', value: round(Qc, 2), unit: 'kVAR' },
      { label: 'กำลังไฟฟ้าปรากฏเดิม (S₁)', value: round(S1, 2), unit: 'kVA' },
      { label: 'กำลังไฟฟ้าปรากฏใหม่ (S₂)', value: round(S2, 2), unit: 'kVA' },
      { label: 'ลดภาระ kVA ลงได้', value: round(S1 - S2, 2), unit: 'kVA' },
    ],
    warnings: [],
  };
}

// ================= MECHANICAL =================

export function calcMechanicalTorquePower(params: {
  mode: 'torque_from_power' | 'power_from_torque';
  powerKw?: number;
  torqueNm?: number;
  rpm: number;
}): CalculationOutput {
  const rpm = assertPositive(assertFinite(params.rpm, 'ความเร็วรอบ (RPM)'), 'ความเร็วรอบ (RPM)');
  if (params.mode === 'torque_from_power') {
    const P = assertPositive(assertFinite(params.powerKw, 'กำลังกล (kW)'), 'กำลังกล (kW)', true);
    const T = (9549.2966 * P) / rpm;
    const hp = P / 0.7457;
    return {
      formula: 'T = (9549.3 × P_kW) / RPM',
      substitutedValues: `T = (9549.3 × ${P} kW) / ${rpm} RPM`,
      results: [
        { label: 'แรงบิด (Torque, T)', value: round(T, 3), unit: 'N·m' },
        { label: 'กำลังม้า (Horsepower)', value: round(hp, 3), unit: 'HP' },
      ],
      warnings: [],
    };
  }
  const T = assertPositive(assertFinite(params.torqueNm, 'แรงบิด (N·m)'), 'แรงบิด (N·m)', true);
  const P = (T * rpm) / 9549.2966;
  const hp = P / 0.7457;
  return {
    formula: 'P_kW = (T × RPM) / 9549.3',
    substitutedValues: `P_kW = (${T} N·m × ${rpm} RPM) / 9549.3`,
    results: [
      { label: 'กำลังกล (Mechanical Power, P)', value: round(P, 3), unit: 'kW' },
      { label: 'กำลังม้า (Horsepower)', value: round(hp, 3), unit: 'HP' },
    ],
    warnings: [],
  };
}

export function calcMotorRpm(params: {
  frequencyHz: number;
  poles: number;
  slipPercent: number;
}): CalculationOutput {
  const f = assertPositive(assertFinite(params.frequencyHz, 'ความถี่ไฟฟ้า (Hz)'), 'ความถี่ไฟฟ้า (Hz)');
  const p = assertPositive(assertFinite(params.poles, 'จำนวนขั้วแม่เหล็ก (Poles)'), 'จำนวนขั้วแม่เหล็ก');
  const slip = assertFinite(params.slipPercent, 'เปอร์เซ็นต์สลิป (Slip %)');
  if (p % 2 !== 0) {
    throw new Error('จำนวนขั้วแม่เหล็ก (Poles) ต้องเป็นเลขคู่ เช่น 2, 4, 6, 8');
  }
  if (slip < 0 || slip >= 100) {
    throw new Error('Slip % ต้องอยู่ในช่วง 0 ถึง 99.9%');
  }
  const Ns = (120 * f) / p;
  const Nr = Ns * (1 - slip / 100);
  return {
    formula: 'N_s = (120 × f) / P, N_r = N_s × (1 - s/100)',
    substitutedValues: `N_s = (120 × ${f}) / ${p}, N_r = ${Ns} × (1 - ${slip}/100)`,
    results: [
      { label: 'ความเร็วซิงโครนัส (Synchronous Speed, N_s)', value: round(Ns, 1), unit: 'RPM' },
      { label: 'ความเร็วรอบเพลาจริง (Rotor Speed, N_r)', value: round(Nr, 1), unit: 'RPM' },
    ],
    warnings: [],
  };
}

export function calcPressureForce(params: {
  forceNewtons: number;
  areaCm2: number;
}): CalculationOutput {
  const F = assertPositive(assertFinite(params.forceNewtons, 'แรงกระทำ (N)'), 'แรงกระทำ (N)', true);
  const A_cm2 = assertPositive(assertFinite(params.areaCm2, 'พื้นที่หน้าตัด (cm²)'), 'พื้นที่หน้าตัด (cm²)');
  const A_m2 = A_cm2 / 10000;
  const Pa = F / A_m2;
  const kPa = Pa / 1000;
  const bar = Pa / 100000;
  const psi = bar * 14.5037738;
  return {
    formula: 'P = F / A (A_m² = A_cm² / 10,000)',
    substitutedValues: `P = ${F} N / ${A_m2} m²`,
    results: [
      { label: 'ความดัน (kPa)', value: round(kPa, 3), unit: 'kPa' },
      { label: 'ความดัน (bar)', value: round(bar, 4), unit: 'bar' },
      { label: 'ความดัน (psi)', value: round(psi, 3), unit: 'psi' },
    ],
    warnings: [],
  };
}

export function calcFlowRate(params: {
  pipeDiameterMm: number;
  velocityMs: number;
}): CalculationOutput {
  const d_mm = assertPositive(assertFinite(params.pipeDiameterMm, 'เส้นผ่านศูนย์กลางภายในท่อ (mm)'), 'เส้นผ่านศูนย์กลางท่อ');
  const v = assertPositive(assertFinite(params.velocityMs, 'ความเร็วการไหล (m/s)'), 'ความเร็วการไหล', true);
  const d_m = d_mm / 1000;
  const A = (Math.PI * d_m * d_m) / 4;
  const Q_m3s = A * v;
  const Q_m3h = Q_m3s * 3600;
  const Q_lpm = Q_m3s * 60000;
  const Q_gpm = Q_lpm * 0.264172;
  const warnings: string[] = [];
  if (v > 3) {
    warnings.push('ความเร็วการไหลในท่อน้ำเกิน 3.0 m/s อาจเกิดเสียงดัง การกัดกร่อน และ Pressure Drop สูง');
  }
  return {
    formula: 'A = π × d² / 4, Q = A × v',
    substitutedValues: `A = π × (${d_m} m)² / 4 = ${round(A, 6)} m², Q = ${round(A, 6)} × ${v} m/s`,
    results: [
      { label: 'อัตราการไหล (m³/h)', value: round(Q_m3h, 3), unit: 'm³/h' },
      { label: 'อัตราการไหล (L/min)', value: round(Q_lpm, 2), unit: 'L/min' },
      { label: 'อัตราการไหล (US GPM)', value: round(Q_gpm, 2), unit: 'GPM' },
    ],
    warnings,
  };
}

// ================= HVAC =================

export function calcTemperatureConversion(params: {
  value: number;
  fromUnit: 'C' | 'F' | 'K';
}): CalculationOutput {
  const val = assertFinite(params.value, 'อุณหภูมิ');
  let C: number;
  if (params.fromUnit === 'C') C = val;
  else if (params.fromUnit === 'F') C = ((val - 32) * 5) / 9;
  else C = val - 273.15;

  if (C < -273.15) {
    throw new Error('อุณหภูมิไม่สามารถต่ำกว่าศูนย์สัมบูรณ์ (-273.15 °C / 0 K) ได้');
  }
  const F = (C * 9) / 5 + 32;
  const K = C + 273.15;

  return {
    formula: '°F = (°C × 9/5) + 32 | K = °C + 273.15',
    substitutedValues: `Input = ${val} °${params.fromUnit}`,
    results: [
      { label: 'องศาเซลเซียส (Celsius)', value: round(C, 2), unit: '°C' },
      { label: 'องศาฟาเรนไฮต์ (Fahrenheit)', value: round(F, 2), unit: '°F' },
      { label: 'เคลวิน (Kelvin)', value: round(K, 2), unit: 'K' },
    ],
    warnings: [],
  };
}

export function calcPressureConversion(params: {
  value: number;
  fromUnit: 'bar' | 'psi' | 'kPa' | 'MPa';
}): CalculationOutput {
  const val = assertFinite(params.value, 'ความดัน');
  let bar: number;
  if (params.fromUnit === 'bar') bar = val;
  else if (params.fromUnit === 'psi') bar = val / 14.5037738;
  else if (params.fromUnit === 'kPa') bar = val / 100;
  else bar = val * 10;

  return {
    formula: '1 bar = 100 kPa = 0.1 MPa = 14.5038 psi',
    substitutedValues: `Input = ${val} ${params.fromUnit}`,
    results: [
      { label: 'bar', value: round(bar, 4), unit: 'bar' },
      { label: 'psi', value: round(bar * 14.5037738, 3), unit: 'psi' },
      { label: 'kPa', value: round(bar * 100, 3), unit: 'kPa' },
      { label: 'MPa', value: round(bar / 10, 4), unit: 'MPa' },
    ],
    warnings: [],
  };
}

export function calcSuperheatSubcooling(params: {
  mode: 'superheat' | 'subcooling';
  measuredTempC: number;
  saturationTempC: number;
}): CalculationOutput {
  const tMeasured = assertFinite(params.measuredTempC, 'อุณหภูมิท่อที่วัดได้ (°C)');
  const tSat = assertFinite(params.saturationTempC, 'อุณหภูมิอิ่มตัวจากเกจวัดความดัน (°C)');
  const warnings: string[] = [];

  if (params.mode === 'superheat') {
    const sh = tMeasured - tSat;
    if (sh < 3) {
      warnings.push('Superheat ต่ำมาก (< 3°C / K) เสี่ยงต่อ Liquid Floodback เข้าคอมเพรสเซอร์');
    } else if (sh > 15) {
      warnings.push('Superheat สูง (> 15°C / K) อาจเกิดจากสารทำความเย็นน้อย, TXV/EEV อุดตัน หรือโหลดความร้อนสูง');
    }
    return {
      formula: 'Superheat = T_suction_line - T_evaporator_saturation',
      substitutedValues: `SH = ${tMeasured} °C - ${tSat} °C`,
      results: [
        { label: 'ค่า Superheat (ΔT)', value: round(sh, 2), unit: 'K (°C)' },
        { label: 'ค่า Superheat (°F)', value: round(sh * 1.8, 2), unit: '°F' },
      ],
      warnings,
      notes: 'ช่วง Superheat ทั่วไปของระบบ TXV อยู่ที่ประมาณ 5–8 K (ขึ้นกับสเปกผู้ผลิต)',
    };
  }

  const sc = tSat - tMeasured;
  if (sc < 2) {
    warnings.push('Subcooling ต่ำ (< 2°C / K) อาจมีฟองแก๊สหน้า Expansion Valve (Flash Gas) หรือน้ำยาขาด');
  } else if (sc > 12) {
    warnings.push('Subcooling สูง (> 12°C / K) อาจเกิดจากการเติมสารทำความเย็นเกินหรือ Condenser ระบายความร้อนมากเกินไป');
  }
  return {
    formula: 'Subcooling = T_condenser_saturation - T_liquid_line',
    substitutedValues: `SC = ${tSat} °C - ${tMeasured} °C`,
    results: [
      { label: 'ค่า Subcooling (ΔT)', value: round(sc, 2), unit: 'K (°C)' },
      { label: 'ค่า Subcooling (°F)', value: round(sc * 1.8, 2), unit: '°F' },
    ],
    warnings,
    notes: 'ช่วง Subcooling ทั่วไปของระบบ TXV อยู่ที่ประมาณ 4–7 K (อ้างอิงคู่มือผู้ผลิตเป็นหลัก)',
  };
}

export function calcCoolingCapacity(params: {
  waterFlowLpm: number;
  tempInC: number;
  tempOutC: number;
  specificHeatKjKgK?: number;
}): CalculationOutput {
  const flowLpm = assertPositive(assertFinite(params.waterFlowLpm, 'อัตราการไหลน้ำเย็น (L/min)'), 'อัตราการไหลน้ำเย็น');
  const tIn = assertFinite(params.tempInC, 'อุณหภูมิน้ำเข้า (°C)');
  const tOut = assertFinite(params.tempOutC, 'อุณหภูมิน้ำออก (°C)');
  const cp = params.specificHeatKjKgK ?? 4.186;
  assertPositive(cp, 'ความจุความร้อนจำเพาะ Cp');

  const dT = tIn - tOut;
  const warnings: string[] = [];
  if (dT <= 0) {
    warnings.push('อุณหภูมิน้ำออกสูงกว่าหรือเท่ากับน้ำเข้า (ΔT ≤ 0) กรุณาตรวจสอบตำแหน่งเซนเซอร์');
  }
  // 1 L/min water ≈ 1/60 kg/s
  const mDot = flowLpm / 60;
  const Q_kW = mDot * cp * Math.abs(dT);
  const Q_btuh = Q_kW * 3412.142;
  const Q_tr = Q_btuh / 12000;

  return {
    formula: 'Q_kW = ṁ × Cp × ΔT (ṁ = L/min ÷ 60, Cp = 4.186 kJ/kg·K)',
    substitutedValues: `Q = ${round(mDot, 4)} kg/s × ${cp} × |${tIn} - ${tOut}| K`,
    results: [
      { label: 'ขนาดทำความเย็น (Cooling Capacity)', value: round(Q_kW, 3), unit: 'kW' },
      { label: 'ขนาดทำความเย็น (BTU/hr)', value: round(Q_btuh, 0), unit: 'BTU/hr' },
      { label: 'ขนาดทำความเย็น (ตันความเย็น)', value: round(Q_tr, 3), unit: 'TR' },
      { label: 'ผลต่างอุณหภูมิ (ΔT)', value: round(dT, 2), unit: '°C' },
    ],
    warnings,
  };
}
