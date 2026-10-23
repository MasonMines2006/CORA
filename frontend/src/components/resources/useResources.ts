import { useCallback, useEffect, useState } from 'react';
import { getResources, ResourceDocument } from '../../API/Index';
import { Loadable } from '../path/useDashboard';

/** Loads GET /learning/resources (every published document) once, with a `reload` for Try again. */
export const useResources = () => {
  const [state, setState] = useState<Loadable<ResourceDocument[]>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getResources(controller.signal)
      .then((data) => setState({ status: 'ready', data }))
      .catch(() => {
        // An abort means we left the page on purpose; that is not an error to show.
        if (!controller.signal.aborted) {
          setState({ status: 'error' });
        }
      });
    return () => controller.abort();
  }, [attempt]);

  const reload = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((count) => count + 1);
  }, []);

  return { documents: state, reload };
};
