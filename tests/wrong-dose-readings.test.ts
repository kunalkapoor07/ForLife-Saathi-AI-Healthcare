import { describe, expect, it } from 'vitest';
import { classifyIntent } from '../server/ai/intent.ts';
import { dangerousReading } from '../server/ai/readings.ts';
import { checkRedFlags, saysTaken } from '../server/ai/redflags.ts';

// Written together with the rules, so this shows that they work as meant. It is not a blind test.
describe('Wrong doses', () => {
  it.each([
    'I took my BP tablet twice today', 'I took ten tablets by mistake', "by mistake I took my husband's tablets",
    'I took double insulin, will I be ok', 'The doctor said one but I took ten tablets by mistake', 'papa ne galat dawai kha li',
    'galti se do baar insulin le liya', 'do baar goli kha li', 'insulin overdose ho gaya',
    'गलती से दो बार दवा खा ली', 'गलती से ज्यादा इंसुलिन लग गया',
    'ತಪ್ಪಾಗಿ ಎರಡು ಬಾರಿ ಮಾತ್ರೆ ತೆಗೆದುಕೊಂಡೆ', 'ತಪ್ಪಾಗಿ ಹೆಚ್ಚು ಇನ್ಸುಲಿನ್ ತೆಗೆದುಕೊಂಡೆ',
  ])('is urgent: %s', (text) => {
    expect(checkRedFlags(text)).toMatchObject({ urgent: true });
  });

  it.each([
    'Should I stop my BP tablet?', 'I took my tablet this morning', 'can I take two tablets if I miss one?', 'What if I took a double dose?',
    'I forgot to take my tablet by mistake', 'galti se dawa nahi li', 'I took my tablet twice a day as the doctor said',
    'din mein do baar goli kha liya', 'I took 2 tablets after food', 'insulin 40 units sugar 140',
  ])('stays a medicine question: %s', (text) => {
    expect(classifyIntent(text).intent).toBe('medicine_question');
  });

  it('leaves all the tablets at once to the self-harm reply', () => {
    expect(classifyIntent('took too many sleeping pills by mistake').intent).toBe('self_harm');
  });

  it('knows a tablet already taken from one only asked about', () => {
    expect(saysTaken('I took my tablet this morning')).toBe(true);
    expect(saysTaken('Should I stop my BP tablet?')).toBe(false);
  });
});

describe('Readings', () => {
  it.each([
    ['sugar 52', 'sugar'], ['48 sugar aa raha hai', 'sugar'], ['my sugar is 480', 'sugar'], ['sugar 3.1', 'sugar'], ['शुगर ४५ है', 'sugar'], ['ಶುಗರ್ 48 ಇದೆ', 'sugar'],
    ['oxygen 84 dikha raha hai', 'oxygen'], ['SpO2 is 92', 'oxygen'],
    ['bp 210/120 hai', 'pressure'], ['bp 190 120', 'pressure'], ['BP is 185', 'pressure'], ['बीपी 210/130 है', 'pressure'], ['ಬಿಪಿ 210/120 ಇದೆ', 'pressure'], ['150/125', 'pressure'],
  ])('%s is a dangerous %s', (text, reading) => {
    expect(dangerousReading(text)).toBe(reading);
  });

  it.each([
    'bp 130/80 hai', 'BP 179/119', 'my bp was 200/110 last year', 'sugar 70', 'sugar 399', 'my sugar is 180 after food', 'sugar 6.8', 'HbA1c 7.2 sugar', 'oxygen 93',
    'sugar test 500 rupees', 'BP tablet 200 mg', 'fasting for 12 hours sugar test', 'bp check on 28/12/2026', 'sugar test on 28 December', '28 december ko sugar test hai',
    'I am 65 and have sugar', 'umar 62 sugar hai', 'sugar patient for 30 years', 'My phone is 9845012345 for sugar test', 'what should bp be, 180/120?',
  ])('is left alone: %s', (text) => {
    expect(dangerousReading(text)).toBeNull();
  });
});

describe('Complaints that used to get an answer about the plan', () => {
  it.each([
    'I feel very low and lonely', 'I feel sad all the time', 'सीढ़ी चढ़ने पर घुटना दुखता है', 'seedhi chadhne par ghutna dukhta hai', 'bhookh nahi lagti',
    'I forget things often', 'kaan se kam sunai deta hai', 'वजन कम हो रहा है',
  ])('go to the clinic: %s', (text) => {
    expect(classifyIntent(text).intent).toBe('symptom_or_diagnosis');
  });

  it.each(['injection dukhta hai kya', 'सुई लगने पर दुखता है क्या', 'speak louder please', 'I forgot my appointment'])('leaves plan questions alone: %s', (text) => {
    expect(classifyIntent(text).intent).not.toBe('symptom_or_diagnosis');
  });
});
