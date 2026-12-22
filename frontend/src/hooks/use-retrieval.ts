import { useMutation } from '@tanstack/react-query';
import type { RetrievalSearchRequest } from '../contracts/retrieval/retrieval.contract';
import * as retrievalService from '../services/retrieval.service';

export function useRetrievalSearchMutation() {
  return useMutation({
    mutationFn: (request: RetrievalSearchRequest) => retrievalService.searchPolicies(request),
  });
}
