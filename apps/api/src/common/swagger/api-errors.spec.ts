import {
  ApiInvalidRequest,
  ApiMissingResource,
  ApiStateConflict,
} from './api-errors';

describe('Swagger error decorators', () => {
  it('builds route decorators with sensible default descriptions', () => {
    const decorators = [
      ApiInvalidRequest(),
      ApiMissingResource(),
      ApiStateConflict(),
    ];

    for (const decorator of decorators) {
      expect(typeof decorator).toBe('function');
    }
  });
});
