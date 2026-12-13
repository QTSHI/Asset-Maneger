import { it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { pollDelay, useMarketTracking } from '../client/src/marketSync';
import { api } from '../client/src/api';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it('reduces idle traffic and polls running jobs within five seconds',()=>{
  expect(2*60000/pollDelay('success')).toBeLessThanOrEqual(4);
  expect(pollDelay('running')).toBeLessThan(5000);
});
it('tracks a delayed refresh after navigation and invalidates each cached valuation once',async()=>{
  const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
  const get=vi.spyOn(api,'get').mockResolvedValue({state:'success',finishedAt:'old'});
  const invalidate=vi.spyOn(client,'invalidateQueries');
  function Track({active}:{active:boolean}) {useMarketTracking(active);return null;}
  const tree=(active:boolean)=><QueryClientProvider client={client}><Track active={active}/></QueryClientProvider>;
  const view=render(tree(true));
  await waitFor(()=>expect(client.getQueryData(['market-status'])).toHaveProperty('finishedAt','old'));
  get.mockResolvedValue({state:'running'});
  act(()=>{client.setQueryData(['market-status'],{state:'running'});});
  await waitFor(()=>expect(client.getQueryData(['market-status'])).toHaveProperty('state','running'));
  view.rerender(tree(false));
  expect(invalidate).not.toHaveBeenCalled();
  get.mockResolvedValue({state:'success',finishedAt:'new',updated:2,failed:1});
  await waitFor(()=>expect(invalidate).toHaveBeenCalledTimes(5),{timeout:4500});
  for(const key of ['dashboard','accounts','assets','meta','attention']) expect(invalidate).toHaveBeenCalledWith({queryKey:[key]});
  view.rerender(tree(true));
  await act(async()=>{await client.refetchQueries({queryKey:['market-status']});});
  expect(invalidate).toHaveBeenCalledTimes(5);
  client.clear();
});
