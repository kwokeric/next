"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { getTaskProgress, type TaskNode } from "@/lib/task-tree";
import { autogrow } from "@/lib/autogrow";
import { ProgressRing } from "./ProgressRing";
import { EditIcon } from "./icons/EditIcon";
import { DeleteIcon } from "./icons/DeleteIcon";
import { TargetIcon } from "./icons/TargetIcon";
import styles from "./TaskRow.module.css";

const SWIPE_THRESHOLD_PX = 80; // 5rem at the default 16px root
const LONG_PRESS_MS = 450;
// How far a finger may drift during a long press before it counts as a
// swipe or scroll instead.
const LONG_PRESS_SLOP_PX = 10;

export function TaskRow({
  task,
  depth,
  badge,
  onToggleStatus,
  onEdit,
  onDelete,
}: {
  task: TaskNode;
  depth: number;
  // Small tag after the title, e.g. "From Sat" for a carried-over task.
  badge?: string;
  onToggleStatus: (task: TaskNode) => void;
  onEdit: (task: TaskNode, title: string) => void;
  onDelete: (task: TaskNode) => void;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const swipeStartX = useRef<number | null>(null);
  const swipeStartY = useRef<number | null>(null);
  const didSwipeRef = useRef(false);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [_taskTitle, setTaskTitle] = useState(task.title);
  const [expanded, setExpanded] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  // Which tray is showing: "left" = swiped left (edit/delete on the
  // trailing edge), "right" = swiped right (focus on the leading edge).
  const [swipe, setSwipe] = useState<"none" | "left" | "right">("none");

  const isDone = task.status === "DONE";
  const hasSubtasks = task.subtasks.length > 0;
  const completedCount = task.subtasks.filter((s) => s.status === "DONE").length;

  const commitEdit = useCallback(() => {
    onEdit(task, _taskTitle);
    setIsEditing(false);
  }, [onEdit, task, _taskTitle]);

  // Exit editing only on a tap outside this row.
  useEffect(() => {
    if (!isEditing) return;

    function handlePointerDown(e: PointerEvent) {
      if (rowRef.current && !rowRef.current.contains(e.target as Node)) {
        commitEdit();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [isEditing, commitEdit]);

  // An open tray (either side) closes on a tap anywhere outside this row,
  // sliding back out the way it came.
  useEffect(() => {
    if (swipe === "none") return;

    function handlePointerDown(e: PointerEvent) {
      if (rowRef.current && !rowRef.current.contains(e.target as Node)) {
        setSwipe("none");
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [swipe]);

  function handleInputChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setTaskTitle(e.target.value);
    autogrow(e.target);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitEdit();
      inputRef.current?.blur();
    }
  }

  const setInputRef = useCallback((el: HTMLTextAreaElement | null) => {
    inputRef.current = el;
    autogrow(el);
  }, []);

  // Swipe left past the threshold reveals the edit/delete buttons; swipe
  // right reveals the Focus button over the ring. A swipe the other way
  // first closes whichever tray is open, like iOS Mail. Done tasks have
  // nothing to focus on, so they only swipe left. Only the final distance
  // matters — the row doesn't track the pointer mid-gesture. Pointer
  // events unify mouse and touch in one handler; .row's
  // user-select/user-drag: none (see CSS) stops a click-drag from being
  // hijacked into a native text-selection drag, which used to cancel the
  // pointer sequence before pointerup fired.
  //
  // Holding still on a row for LONG_PRESS_MS opens the Focus button too,
  // the same as swiping right. Moving past the slop (a swipe or a scroll),
  // lifting early, or a cancelled pointer abandons the press. Not while
  // editing, where a long press is the platform's text-selection gesture.
  function cancelLongPress() {
    if (longPressTimer.current !== null) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }

  useEffect(() => cancelLongPress, []);

  function handleRowPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    swipeStartX.current = e.clientX;
    swipeStartY.current = e.clientY;
    // A long press on touch may not be followed by a click, so don't let
    // the previous gesture's "swallow the next click" flag linger.
    didSwipeRef.current = false;

    cancelLongPress();
    if (isDone || isEditing) return;
    longPressTimer.current = setTimeout(() => {
      longPressTimer.current = null;
      // End the gesture here: the pointerup that follows is ignored, and
      // the click it may leave behind is swallowed.
      swipeStartX.current = null;
      didSwipeRef.current = true;
      // A mouse press focuses the title textarea natively; a long press
      // isn't a request to type, so don't leave it (or a keyboard) up.
      inputRef.current?.blur();
      setSwipe("right");
      navigator.vibrate?.(10);
    }, LONG_PRESS_MS);
  }

  function handleRowPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (longPressTimer.current === null || swipeStartX.current === null) return;
    const dx = e.clientX - swipeStartX.current;
    const dy = e.clientY - (swipeStartY.current ?? e.clientY);
    if (Math.hypot(dx, dy) > LONG_PRESS_SLOP_PX) cancelLongPress();
  }

  function handleRowPointerCancel() {
    cancelLongPress();
    swipeStartX.current = null;
  }

  function handleRowPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    cancelLongPress();
    if (swipeStartX.current === null) return;
    const dx = e.clientX - swipeStartX.current;
    swipeStartX.current = null;
    didSwipeRef.current = Math.abs(dx) > 10;
    if (dx < -SWIPE_THRESHOLD_PX) {
      setSwipe((s) => (s === "right" ? "none" : "left"));
    } else if (dx > SWIPE_THRESHOLD_PX) {
      setSwipe((s) => (s === "left" || isDone ? "none" : "right"));
    }
  }

  // Swallow the click a swipe gesture leaves behind, so it doesn't also
  // toggle status or enter edit mode.
  function handleRowClickCapture(e: React.MouseEvent) {
    if (didSwipeRef.current) {
      didSwipeRef.current = false;
      e.stopPropagation();
      // On touch, the textarea is focused around this click (after the
      // finger lifts), so undo that here rather than in the gesture.
      if (!isEditing) inputRef.current?.blur();
    }
  }

  return (
    // Only the root of a task tree is its own card — nested subtasks render
    // inside that same card rather than getting cards of their own.
    <li
      className={depth === 0 ? styles.card : styles.listItem}
      style={depth > 0 ? { marginLeft: 24 } : undefined}
    >
      <div
        className={styles.row}
        ref={rowRef}
        onPointerDown={handleRowPointerDown}
        onPointerMove={handleRowPointerMove}
        onPointerUp={handleRowPointerUp}
        onPointerCancel={handleRowPointerCancel}
        onClickCapture={handleRowClickCapture}
        // Touch browsers open a context menu on long press, which would
        // fight the Focus gesture. Left alone while editing, where it
        // offers paste and the like.
        onContextMenu={isEditing ? undefined : (e) => e.preventDefault()}
      >
        {/* Grows out of the ring when the row is swiped right (see
            .focusPill), overlaying the ring and the start of the title
            rather than pushing them aside. Labeled, not just an icon, so
            it's clear what it does. */}
        {!isDone && (
          <Link
            href={`/focus?task=${task.id}`}
            className={`${styles.focusPill} ${swipe === "right" ? styles.focusPillOpen : ""}`}
            aria-label={`Focus on ${task.title}`}
          >
            <TargetIcon size={16} className={styles.focusIcon} />
            <span className={styles.focusLabel}>Focus</span>
          </Link>
        )}

        <span className={styles.ringSlot}>
          <ProgressRing
            handleToggleStatus={() => onToggleStatus(task)}
            progress={getTaskProgress(task)}
            size={24}
            showLabel={false}
          />
        </span>

        <span
          className={`${styles.title} ${isDone ? styles.titleDone : ""}`}
          onClick={() => setIsEditing(true)}
        >
          <textarea
            className={styles.input}
            rows={1}
            value={_taskTitle}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            ref={setInputRef}
          />
        </span>

        {badge && <span className={styles.badge}>{badge}</span>}

        {hasSubtasks && (
          <button
            className={styles.countPill}
            aria-label={expanded ? "Collapse" : "Expand"}
            onClick={() => setExpanded((v) => !v)}
          >
            <span>
              {completedCount}/{task.subtasks.length}
            </span>
            <svg
              width="14"
              height="14"
              viewBox="0 0 16 16"
              className={expanded ? styles.chevronExpanded : styles.chevron}
            >
              <path
                d="M4 6 L8 10 L12 6"
                stroke="currentColor"
                strokeWidth="1.75"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        )}

        <div className={`${styles.actions} ${swipe === "left" ? styles.actionsOpen : ""}`}>
          <Link
            href={`/tasks/${task.id}/edit`}
            className={styles.editButton}
            aria-label="Edit task"
          >
            <EditIcon size={20} />
          </Link>

          <button
            onClick={() => onDelete(task)}
            className={styles.deleteButton}
            aria-label="Delete task"
          >
            <DeleteIcon size={16} />
          </button>
        </div>
      </div>

      {expanded && hasSubtasks && (
        <ul className={styles.subList}>
          {task.subtasks.map((subtask) => (
            <TaskRow
              key={subtask.id}
              task={subtask}
              depth={depth + 1}
              onToggleStatus={onToggleStatus}
              onDelete={onDelete}
              onEdit={onEdit}
            />
          ))}
        </ul>
      )}
    </li>
  );
}
