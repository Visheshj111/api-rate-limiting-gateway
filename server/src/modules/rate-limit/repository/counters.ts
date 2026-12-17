import { redis } from "../../../redis.js";
import { randomUUID } from "node:crypto";

const script = `
local time = redis.call('TIME')
local now = tonumber(time[1]) * 1000 + math.floor(tonumber(time[2]) / 1000)
local states, remaining = {}, {}
local allowed, limiting, retry = 1, #KEYS, 0
for i, key in ipairs(KEYS) do
  local offset = (i - 1) * 3
  local kind = ARGV[offset + 1]
  local limit = tonumber(ARGV[offset + 2])
  local window = tonumber(ARGV[offset + 3])
  local available, wait
  if kind == 'sliding_window' then
    available = math.max(0, limit - redis.call('ZCOUNT', key, '(' .. (now - window), '+inf'))
    wait = 0
    if available < 1 then
      local oldest = redis.call('ZRANGEBYSCORE', key, '(' .. (now - window), '+inf', 'WITHSCORES', 'LIMIT', 0, 1)
      wait = math.max(1, tonumber(oldest[2]) + window - now)
    end
  else
    local bucket = redis.call('HMGET', key, 'tokens', 'ts')
    local tokens = tonumber(bucket[1]) or limit
    local ts = tonumber(bucket[2]) or now
    available = math.min(limit, tokens + math.max(0, now - ts) * limit / window)
    wait = available < 1 and math.ceil((1 - available) * window / limit) or 0
  end
  states[i] = {kind, available, window}
  remaining[i] = math.floor(available)
  if available < 1 then
    allowed = 0
    if wait > retry then limiting = i; retry = wait end
  end
end
if allowed == 1 then
  for i, key in ipairs(KEYS) do
    local state = states[i]
    if state[1] == 'sliding_window' then
      redis.call('ZREMRANGEBYSCORE', key, 0, now - state[3])
      redis.call('ZADD', key, now, ARGV[#KEYS * 3 + 1])
    else
      redis.call('HSET', key, 'tokens', state[2] - 1, 'ts', now)
    end
    redis.call('PEXPIRE', key, state[3] + 1000)
    remaining[i] = math.floor(state[2] - 1)
  end
end
return {allowed, limiting, retry, unpack(remaining)}
`;

export async function consumeCounters(keys: string[], args: (string | number)[]) {
  return await redis.eval(script, keys.length, ...keys, ...args, randomUUID()) as number[];
}
