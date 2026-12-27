import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { Search, X, Check, ChevronDown } from 'lucide-react';
import { Employee } from '../types';

interface EmployeeSearchPickerProps {
  employees: Employee[];
  selectedEmployeeId: string;
  onSelectEmployee: (employee: Employee) => void;
  className?: string;
  placeholder?: string;
  label?: string;
  required?: boolean;
  disabled?: boolean;
}

export const EmployeeSearchPicker: React.FC<EmployeeSearchPickerProps> = ({
  employees,
  selectedEmployeeId,
  onSelectEmployee,
  className = '',
  placeholder = 'Search employee by name, ID (e.g. 1003), QID, or department...',
  label = 'Select Employee',
  required = true,
  disabled = false
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedEmployee = employees.find(e => e.id === selectedEmployeeId);

  const placeMenu = () => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const gap = 6;
    const desired = 320;
    const spaceBelow = window.innerHeight - rect.bottom - gap - 8;
    const spaceAbove = rect.top - gap - 8;
    const openDown = spaceBelow >= 160 || spaceBelow >= spaceAbove;
    const maxHeight = Math.max(160, Math.min(desired, openDown ? spaceBelow : spaceAbove));
    setMenuStyle({
      position: 'fixed',
      left: rect.left,
      width: rect.width,
      maxHeight,
      zIndex: 9999,
      ...(openDown
        ? { top: rect.bottom + gap }
        : { bottom: window.innerHeight - rect.top + gap })
    });
  };

  useLayoutEffect(() => {
    if (!isOpen) return;
    placeMenu();
    const onReflow = () => placeMenu();
    window.addEventListener('resize', onReflow);
    window.addEventListener('scroll', onReflow, true);
    return () => {
      window.removeEventListener('resize', onReflow);
      window.removeEventListener('scroll', onReflow, true);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    function handleClickOutside(event: MouseEvent | TouchEvent) {
      const node = event.target as Node;
      if (wrapperRef.current?.contains(node)) return;
      if (menuRef.current?.contains(node)) return;
      setIsOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside, true);
    document.addEventListener('touchstart', handleClickOutside, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside, true);
      document.removeEventListener('touchstart', handleClickOutside, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const filteredEmployees = employees.filter(emp => {
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    return (
      emp.name.toLowerCase().includes(term) ||
      (emp.empNo && emp.empNo.toLowerCase().includes(term)) ||
      (emp.qid && emp.qid.includes(term)) ||
      (emp.designation && emp.designation.toLowerCase().includes(term)) ||
      (emp.department && emp.department.toLowerCase().includes(term)) ||
      (emp.nationality && emp.nationality.toLowerCase().includes(term))
    );
  });

  const handleSelect = (emp: Employee) => {
    onSelectEmployee(emp);
    setIsOpen(false);
    setSearchTerm('');
  };

  const menu = isOpen ? (
    <div
      ref={menuRef}
      style={menuStyle}
      className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl overflow-hidden flex flex-col"
    >
      <div className="p-2 border-b border-slate-800 bg-slate-950 flex items-center space-x-2 shrink-0">
        <Search className="w-4 h-4 text-amber-400 shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={searchTerm}
          onChange={e => setSearchTerm(e.target.value)}
          placeholder={placeholder}
          className="w-full bg-transparent text-slate-100 text-xs font-medium placeholder-slate-500 focus:outline-none"
        />
        {searchTerm && (
          <button type="button" onClick={() => setSearchTerm('')} className="p-1 text-slate-400 hover:text-slate-200">
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="overflow-y-auto min-h-0 flex-1 divide-y divide-slate-800/60 p-1">
        {filteredEmployees.length === 0 ? (
          <div className="p-4 text-center text-slate-400 text-xs">
            No employee found matching "{searchTerm}".
          </div>
        ) : (
          filteredEmployees.map(emp => {
            const isSelected = emp.id === selectedEmployeeId;
            return (
              <button
                key={emp.id}
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => handleSelect(emp)}
                className={`w-full text-left p-2.5 rounded-lg flex items-center justify-between transition ${
                  isSelected ? 'bg-amber-500/20 text-amber-300' : 'hover:bg-slate-800 text-slate-200'
                }`}
              >
                <div className="flex items-center space-x-2.5 min-w-0 pr-2">
                  <div className={`w-8 h-8 rounded-lg font-bold text-xs flex items-center justify-center shrink-0 border ${
                    isSelected
                      ? 'bg-amber-500 text-slate-950 border-amber-400 font-black'
                      : 'bg-slate-800 text-slate-300 border-slate-700'
                  }`}>
                    {emp.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center space-x-2">
                      <span className="font-bold text-xs text-white truncate">{emp.name}</span>
                      <span className="bg-slate-950 border border-slate-700 text-amber-400 font-mono text-[10px] px-1.5 py-0.2 rounded font-bold shrink-0">
                        #{emp.empNo}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 flex items-center space-x-2 mt-0.5">
                      <span className="truncate">{emp.designation}</span>
                      <span>•</span>
                      <span className="truncate text-slate-500">{emp.department}</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center space-x-2 shrink-0">
                  {emp.qid && (
                    <span className="text-[10px] font-mono text-slate-400 hidden sm:inline-block">QID: {emp.qid}</span>
                  )}
                  {isSelected && <Check className="w-4 h-4 text-amber-400" />}
                </div>
              </button>
            );
          })
        )}
      </div>

      <div className="p-1.5 bg-slate-950 border-t border-slate-800 text-[10px] text-slate-500 flex items-center justify-between px-3 shrink-0">
        <span>Showing {filteredEmployees.length} of {employees.length}</span>
        <span className="text-amber-400/80 font-medium">Click to select</span>
      </div>
    </div>
  ) : null;

  return (
    <div className={`relative ${className}`} ref={wrapperRef}>
      {label && (
        <div className="flex items-center justify-between mb-1">
          <label className="text-xs font-bold text-slate-300">
            {label} {required && <span className="text-rose-400">*</span>}
          </label>
          <span className="text-[10px] text-slate-400 font-mono">
            {employees.length} employees available
          </span>
        </div>
      )}

      <div className="relative">
        <div
          ref={triggerRef}
          onClick={() => {
            if (!disabled) {
              setIsOpen(true);
              setTimeout(() => inputRef.current?.focus(), 50);
            }
          }}
          className={`w-full bg-slate-950 border ${
            isOpen ? 'border-amber-500 ring-2 ring-amber-500/20' : 'border-slate-700 hover:border-slate-600'
          } rounded-xl px-3 py-2 text-xs flex items-center justify-between cursor-pointer transition select-none ${
            disabled ? 'opacity-60 cursor-not-allowed' : ''
          }`}
        >
          {selectedEmployee ? (
            <div className="flex items-center space-x-2.5 min-w-0 pr-2">
              <div className="w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold text-xs flex items-center justify-center shrink-0">
                {selectedEmployee.name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex items-center space-x-2">
                  <span className="font-bold text-slate-100 truncate">{selectedEmployee.name}</span>
                  <span className="bg-slate-800 text-amber-400 font-mono text-[10px] px-1.5 py-0.5 rounded font-bold shrink-0">
                    ID: {selectedEmployee.empNo}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {selectedEmployee.designation} • {selectedEmployee.department}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center space-x-2 text-slate-400">
              <Search className="w-4 h-4 text-slate-500" />
              <span>Search employee name or ID...</span>
            </div>
          )}
          <ChevronDown className={`w-4 h-4 shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180 text-amber-400' : 'text-slate-400'}`} />
        </div>
      </div>

      {menu && createPortal(menu, document.body)}
    </div>
  );
};