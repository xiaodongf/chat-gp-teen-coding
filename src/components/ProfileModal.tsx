import React, { useState } from 'react';
import { UserPlus, X, ShieldCheck, GraduationCap } from 'lucide-react';
import type { StudentProfile, UserRole } from '../core/types';

interface ProfileModalProps {
  open: boolean;
  profiles: StudentProfile[];
  activeProfileId: string;
  onSelectProfile: (profile: StudentProfile) => void;
  onCreateProfile: (input: {
    displayName: string;
    role: UserRole;
    pin?: string;
  }) => Promise<void>;
  onClose: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  open,
  profiles,
  activeProfileId,
  onSelectProfile,
  onCreateProfile,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [role, setRole] = useState<UserRole>('student');
  const [pin, setPin] = useState('');
  const [pendingPinProfile, setPendingPinProfile] = useState<StudentProfile | null>(null);
  const [enteredPin, setEnteredPin] = useState('');
  const [pinError, setPinError] = useState('');

  if (!open) return null;

  const handlePick = (p: StudentProfile) => {
    if (p.pin && p.id !== activeProfileId) {
      setPendingPinProfile(p);
      setEnteredPin('');
      setPinError('');
      return;
    }
    onSelectProfile(p);
    onClose();
  };

  const handleVerifyPin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingPinProfile) return;
    if (enteredPin.trim() === pendingPinProfile.pin) {
      onSelectProfile(pendingPinProfile);
      setPendingPinProfile(null);
      onClose();
    } else {
      setPinError('Incorrect PIN. Please try again.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onCreateProfile({ displayName: name.trim(), role, pin: pin.trim() || undefined });
    setName('');
    setPin('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <h2 className="text-base font-semibold">Switch or Add Profile</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Each student gets their own isolated workspace and submission history.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {pendingPinProfile ? (
          <form onSubmit={handleVerifyPin} className="space-y-3">
            <p className="text-sm">
              Enter PIN for <strong>{pendingPinProfile.displayName}</strong>:
            </p>
            <input
              type="password"
              autoFocus
              value={enteredPin}
              onChange={(e) => setEnteredPin(e.target.value)}
              placeholder="PIN"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
            {pinError && <p className="text-xs text-rose-600">{pinError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingPinProfile(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs cursor-pointer"
              >
                Back
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                Unlock
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto">
              {profiles.map((p) => {
                const isActive = p.id === activeProfileId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handlePick(p)}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      isActive
                        ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                        : 'border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                    }`}
                  >
                    <div
                      className="w-8 h-8 rounded-full text-white flex items-center justify-center font-bold text-xs shrink-0"
                      style={{ backgroundColor: p.avatarColor }}
                    >
                      {p.displayName.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold truncate">{p.displayName}</div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1">
                        {p.role === 'instructor' ? (
                          <ShieldCheck className="w-3 h-3 text-purple-500" />
                        ) : (
                          <GraduationCap className="w-3 h-3 text-indigo-500" />
                        )}
                        <span className="capitalize">{p.role}</span>
                        {p.pin && <span>· PIN</span>}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <form
              onSubmit={handleCreate}
              className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5"
            >
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <UserPlus className="w-3.5 h-3.5" /> Add New Student or Instructor
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Student name (e.g. Maya)"
                  className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                >
                  <option value="student">Student</option>
                  <option value="instructor">Instructor</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="password"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Optional PIN (leave blank for quick switch)"
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Create &amp; Sign In
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
};
