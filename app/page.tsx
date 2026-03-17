"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";

type Frequency = "daily" | "workday" | "weekend";

type DisciplineConfig = {
  disciplineName: string;
  frequency: Frequency;
  reminderTime: string;
};

type ReminderState = {
  id: string;
  dateKey: string;
  deadlineTs: number;
  openedAtTs: number;
};

type AppState = {
  config: DisciplineConfig;
  energy: number;
  completionDates: string[];
  missedDates: string[];
  missStreak: number;
  lastEvaluatedDate: string;
  activeReminder?: ReminderState;
  message: string;
  taskFailed: boolean;
};

const STORAGE_KEY = "discipline-supervisor-v1";
const MAX_ENERGY = 10;
const START_ENERGY = 3;

const defaultState: AppState = {
  config: {
    disciplineName: "",
    frequency: "daily",
    reminderTime: "09:00"
  },
  energy: START_ENERGY,
  completionDates: [],
  missedDates: [],
  missStreak: 0,
  lastEvaluatedDate: getDateKey(new Date()),
  message: "准备好开始今天的纪律行动吧。",
  taskFailed: false
};

function getDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function isActiveDay(date: Date, frequency: Frequency): boolean {
  const day = date.getDay();
  if (frequency === "daily") return true;
  if (frequency === "workday") return day >= 1 && day <= 5;
  return day === 0 || day === 6;
}

function addDays(date: Date, days: number): Date {
  const cloned = new Date(date);
  cloned.setDate(cloned.getDate() + days);
  return cloned;
}

function getReminderTimestamp(date: Date, time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  const d = new Date(date);
  d.setHours(hours, minutes, 0, 0);
  return d.getTime();
}

function evaluateMissedDays(state: AppState, now: Date): AppState {
  const updated = { ...state, missedDates: [...state.missedDates] };
  const lastDate = new Date(state.lastEvaluatedDate + "T00:00:00");
  const today = new Date(getDateKey(now) + "T00:00:00");

  let cursor = addDays(lastDate, 1);

  while (cursor <= today) {
    const dateKey = getDateKey(cursor);
    const isExpected = state.config.disciplineName && isActiveDay(cursor, state.config.frequency);
    const alreadyDone = updated.completionDates.includes(dateKey);
    const alreadyMissed = updated.missedDates.includes(dateKey);

    if (isExpected && !alreadyDone && !alreadyMissed) {
      updated.missedDates.push(dateKey);
      updated.missStreak += 1;
      if (updated.missStreak >= 2) {
        updated.energy -= 1;
        updated.missStreak = 0;
      }
    }

    if (alreadyDone) {
      updated.missStreak = 0;
    }

    cursor = addDays(cursor, 1);
  }

  updated.lastEvaluatedDate = getDateKey(now);

  if (updated.energy < 0) {
    updated.taskFailed = true;
    updated.message = "能量低于 0，任务失败。休整一下再重新开始。";
  }

  return updated;
}

function getFrequencyLabel(freq: Frequency): string {
  if (freq === "daily") return "每天";
  if (freq === "workday") return "工作日";
  return "周末";
}

export default function Home() {
  const [state, setState] = useState<AppState>(defaultState);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as AppState;
      const checked = evaluateMissedDays(parsed, new Date());
      setState(checked);
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [state, loaded]);

  useEffect(() => {
    if (!loaded || !state.config.disciplineName || state.taskFailed) return;

    const timer = window.setInterval(() => {
      setState((prev) => {
        const now = new Date();
        let next = evaluateMissedDays(prev, now);

        if (next.activeReminder && now.getTime() > next.activeReminder.deadlineTs) {
          if (!next.missedDates.includes(next.activeReminder.dateKey)) {
            next.missedDates = [...next.missedDates, next.activeReminder.dateKey];
            next.missStreak += 1;
            if (next.missStreak >= 2) {
              next.energy -= 1;
              next.missStreak = 0;
            }
          }
          next.activeReminder = undefined;
          next.message = "这次错过了，别灰心，下一次准时完成就好。";
        }

        const todayKey = getDateKey(now);
        const shouldTrigger =
          isActiveDay(now, next.config.frequency) &&
          !next.completionDates.includes(todayKey) &&
          !next.missedDates.includes(todayKey) &&
          now.getTime() >= getReminderTimestamp(now, next.config.reminderTime) &&
          !next.activeReminder;

        if (shouldTrigger) {
          next.activeReminder = {
            id: `${todayKey}-${next.config.reminderTime}`,
            dateKey: todayKey,
            openedAtTs: now.getTime(),
            deadlineTs: now.getTime() + 5 * 60 * 1000
          };
          next.message = "纪律时刻到！5 分钟内点击完成，收获 1 点能量 ⚡";
        }

        if (next.energy < 0) {
          next.taskFailed = true;
          next.message = "能量低于 0，任务失败。休整一下再重新开始。";
        }

        return next;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [loaded, state.config.disciplineName, state.config.frequency, state.config.reminderTime, state.taskFailed]);

  const handleSaveConfig = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const disciplineName = String(formData.get("disciplineName") ?? "").trim();
    const reminderTime = String(formData.get("reminderTime") ?? "09:00");
    const frequency = String(formData.get("frequency") ?? "daily") as Frequency;

    if (!disciplineName) {
      setState((prev) => ({ ...prev, message: "请先填写纪律名称。" }));
      return;
    }

    setState((prev) => ({
      ...prev,
      config: { disciplineName, frequency, reminderTime },
      message: `已设置：${disciplineName}（${getFrequencyLabel(frequency)} ${reminderTime}）`
    }));
  };

  const completeReminder = () => {
    setState((prev) => {
      if (!prev.activeReminder) return prev;
      const nowTs = Date.now();
      const inTime = nowTs <= prev.activeReminder.deadlineTs;
      const dateKey = prev.activeReminder.dateKey;

      const completionDates = prev.completionDates.includes(dateKey)
        ? prev.completionDates
        : [...prev.completionDates, dateKey];

      return {
        ...prev,
        completionDates,
        missStreak: 0,
        activeReminder: undefined,
        energy: inTime ? Math.min(MAX_ENERGY, prev.energy + 1) : prev.energy,
        message: inTime
          ? "完成成功！今天稳住节奏了，能量 +1。"
          : "已完成，但超时了。坚持本身就是进步。"
      };
    });
  };

  const resetAll = () => {
    window.localStorage.removeItem(STORAGE_KEY);
    setState(defaultState);
  };

  const energyPercent = useMemo(() => Math.max(0, Math.min(100, (state.energy / MAX_ENERGY) * 100)), [state.energy]);

  if (!loaded) {
    return <main className="container">加载中...</main>;
  }

  return (
    <main className="container">
      <section className="card">
        <h1>纪律监督</h1>
        <p className="sub">简洁执行，稳步积累能量。</p>

        <div className="energyBox">
          <div className="energyHeader">
            <span>能量值</span>
            <strong>
              {state.energy} / {MAX_ENERGY}
            </strong>
          </div>
          <div className="barBg">
            <div className="barFill" style={{ width: `${energyPercent}%` }} />
          </div>
          <small>初始 3 点；连续 2 天未完成会扣 1 点，低于 0 任务失败。</small>
        </div>

        <form onSubmit={handleSaveConfig} className="form">
          <label>
            纪律名称
            <input name="disciplineName" defaultValue={state.config.disciplineName} placeholder="例如：晨间拉伸" />
          </label>

          <label>
            提醒频率
            <select name="frequency" defaultValue={state.config.frequency}>
              <option value="daily">每天</option>
              <option value="workday">工作日</option>
              <option value="weekend">周末</option>
            </select>
          </label>

          <label>
            提醒时间
            <input name="reminderTime" type="time" defaultValue={state.config.reminderTime} />
          </label>

          <button type="submit" className="primary">
            保存设置
          </button>
        </form>

        <p className="message">{state.message}</p>

        <button type="button" className="ghost" onClick={resetAll}>
          重置数据
        </button>
      </section>

      {state.activeReminder && (
        <div className="modalWrap" role="dialog" aria-modal="true">
          <div className="modal">
            <p className="emoji">⏰⚡</p>
            <h2>{state.config.disciplineName || "纪律任务"}</h2>
            <p>5 分钟挑战开始！点一下“我完成了”来收下今日能量。</p>
            <button className="primary" onClick={completeReminder}>
              我完成了
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
