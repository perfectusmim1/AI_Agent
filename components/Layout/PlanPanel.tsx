import React from 'react';
import { PlanItem } from '../../types';
import { ChevronDown, CheckCircle2, Circle, ListTodo, Loader2 } from 'lucide-react';

interface PlanPanelProps {
  plan: PlanItem[];
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}

const PlanPanel: React.FC<PlanPanelProps> = ({ plan, isCollapsed, onToggleCollapse }) => {
  if (plan.length === 0) return null;

  const completedCount = plan.filter(i => i.completed).length;
  const progressPercent = Math.round((completedCount / plan.length) * 100);

  return (
    <div className="border-b border-bolt-border bg-bolt-dark/50 backdrop-blur-sm">
      {/* Header */}
      <div 
        className="group flex items-center justify-between px-4 py-3 cursor-pointer hover:bg-neutral-900/50 transition-colors select-none"
        onClick={onToggleCollapse}
      >
        <div className="flex items-center gap-3">
          <div className="relative">
            <ListTodo className="w-4 h-4 text-bolt-accent" />
            {progressPercent === 100 && (
              <span className="absolute -top-1 -right-1 flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500"></span>
              </span>
            )}
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-medium text-neutral-200 group-hover:text-white transition-colors">Project Plan</span>
          </div>
        </div>
        
        <div className="flex items-center gap-3">
           <div className="h-1.5 w-16 bg-neutral-800 rounded-full overflow-hidden">
              <div 
                className="h-full bg-bolt-accent transition-all duration-500 ease-out" 
                style={{ width: `${progressPercent}%` }}
              />
           </div>
           <ChevronDown className={`w-4 h-4 text-neutral-500 transition-transform duration-300 ${isCollapsed ? '' : 'rotate-180'}`} />
        </div>
      </div>

      {/* Animated Body */}
      <div 
        className={`grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] ${
          isCollapsed ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'
        }`}
      >
        <div className="overflow-hidden">
          <div className="px-4 pb-4 pt-1 space-y-1">
            {plan.map((item, index) => (
              <div 
                key={item.id} 
                className={`group flex gap-3 p-2 rounded-md transition-all duration-200 border border-transparent ${
                    item.inProgress ? 'bg-blue-950/10 border-blue-900/20' : 'hover:bg-neutral-900/40'
                }`}
                style={{ transitionDelay: `${index * 50}ms` }}
              >
                {/* Icon Column */}
                <div className="mt-0.5 flex-shrink-0">
                  {item.completed ? (
                    <CheckCircle2 className="w-4 h-4 text-neutral-600" />
                  ) : item.inProgress ? (
                    <Loader2 className="w-4 h-4 text-bolt-accent animate-spin" />
                  ) : (
                    <div className="w-4 h-4 flex items-center justify-center">
                        <div className="w-1.5 h-1.5 rounded-full bg-neutral-700 group-hover:bg-neutral-600 transition-colors" />
                    </div>
                  )}
                </div>

                {/* Text Column */}
                <div className="flex-1 min-w-0">
                  <p className={`text-xs font-medium leading-relaxed ${
                    item.completed ? 'text-neutral-600 line-through decoration-neutral-700' : 
                    item.inProgress ? 'text-blue-200' : 'text-neutral-400 group-hover:text-neutral-300'
                  }`}>
                    {item.title}
                  </p>
                  {item.description && !item.completed && (
                    <p className="text-[10px] text-neutral-600 mt-0.5 truncate group-hover:whitespace-normal group-hover:text-neutral-500 transition-colors">
                      {item.description}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default PlanPanel;