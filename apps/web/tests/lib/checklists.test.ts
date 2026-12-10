import {
  OPAQUE_PATIENT_REFERENCE,
  buildDisplayLabelPreview,
  isActiveChecklist,
  validatePreferredName,
  validateSurnameInitial,
} from '../../src/lib/checklists';

describe('isActiveChecklist', () => {
  it('treats draft and active runs as open', () => {
    expect(isActiveChecklist({ status: 'DRAFT' } as never)).toBe(true);
    expect(isActiveChecklist({ status: 'ACTIVE' } as never)).toBe(true);
  });

  it('treats completed and cancelled runs as closed', () => {
    expect(isActiveChecklist({ status: 'COMPLETED' } as never)).toBe(false);
    expect(isActiveChecklist({ status: 'CANCELLED' } as never)).toBe(false);
  });
});

describe('validatePreferredName', () => {
  it('requires a value', () => {
    expect(validatePreferredName('   ')).toBe('Preferred name is required.');
  });

  it('rejects names outside two to thirty characters', () => {
    expect(validatePreferredName('J')).toBe(
      'Preferred name must be 2–30 characters.'
    );
    expect(validatePreferredName('J'.repeat(31))).toBe(
      'Preferred name must be 2–30 characters.'
    );
  });

  it('rejects characters outside letters, hyphen and apostrophe', () => {
    expect(validatePreferredName('Justin1')).toBe(
      'Preferred name may contain letters, hyphen or apostrophe only.'
    );
    expect(validatePreferredName('Justin B')).toBe(
      'Preferred name may contain letters, hyphen or apostrophe only.'
    );
  });

  it('accepts valid names including hyphens and apostrophes', () => {
    expect(validatePreferredName('Jo')).toBeNull();
    expect(validatePreferredName("D'Arcy")).toBeNull();
    expect(validatePreferredName('Anne-Marie')).toBeNull();
  });
});

describe('validateSurnameInitial', () => {
  it('requires a value', () => {
    expect(validateSurnameInitial(' ')).toBe('Surname initial is required.');
  });

  it('rejects anything other than a single letter', () => {
    expect(validateSurnameInitial('12')).toBe(
      'Surname initial must be a single letter A–Z.'
    );
  });

  it('accepts a single letter in either case', () => {
    expect(validateSurnameInitial('b')).toBeNull();
    expect(validateSurnameInitial('B')).toBeNull();
  });
});

describe('buildDisplayLabelPreview', () => {
  it('returns an empty string when both fields are empty', () => {
    expect(buildDisplayLabelPreview('  ', ' ')).toBe('');
  });

  it('returns only the surname initial when no name is supplied', () => {
    expect(buildDisplayLabelPreview('', 'b')).toBe('B');
  });

  it('returns only the preferred name when no initial is supplied', () => {
    expect(buildDisplayLabelPreview(' Justin ', ' ')).toBe('Justin');
  });

  it('joins the trimmed name and upper-cased initial', () => {
    expect(buildDisplayLabelPreview(' Justin ', ' b ')).toBe('JustinB');
  });
});

describe('OPAQUE_PATIENT_REFERENCE', () => {
  it('accepts server-generated references and rejects other formats', () => {
    expect(OPAQUE_PATIENT_REFERENCE.test('PT-ABC123')).toBe(true);
    expect(OPAQUE_PATIENT_REFERENCE.test('ABC123')).toBe(false);
    expect(OPAQUE_PATIENT_REFERENCE.test('PT-abc123')).toBe(false);
  });
});
