import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

/** Standard auth documentation for JWT-protected routes. */
export function ApiAuthenticatedRoute() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiUnauthorizedResponse({
      description: 'Missing, expired or invalid bearer token',
    }),
    ApiForbiddenResponse({
      description: 'Authenticated user cannot perform this action',
    })
  );
}

export function ApiInvalidRequest(
  description = 'Request body failed validation'
) {
  return applyDecorators(ApiBadRequestResponse({ description }));
}

export function ApiMissingResource(description = 'Resource not found') {
  return applyDecorators(ApiNotFoundResponse({ description }));
}

export function ApiStateConflict(
  description = 'State change is not permitted'
) {
  return applyDecorators(ApiConflictResponse({ description }));
}
