
import React, { useState, useMemo, useEffect, useRef } from 'react';
import Sidebar from './components/Sidebar';
import Dashboard from './components/Dashboard';
import SpecEditor from './components/SpecEditor';
import LiveCommander from './components/LiveCommander';
import { AppSection, ProjectSpec, SubTask } from './types';
import { geminiService } from './services/geminiService';

interface UndoAction {
  projectId: string;
  taskId: string;
  originalStatus: boolean;
  taskTitle: string;
}

const App: React.FC = () => {
  const [activeSection, setActiveSection] = useState<AppSection>(AppSection.DASHBOARD);
  const [projects, setProjects] = useState<ProjectSpec[]>([]);
  
  // Filtering States
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed' | 'overdue'>('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'week'>('all');
  const [showCompletedTasks, setShowCompletedTasks] = useState<{ [key: string]: boolean }>({});
  
  // Interaction States
  const [activeOverlayTaskId, setActiveOverlayTaskId] = useState<string | null>(null);
  const [summaries, setSummaries] = useState<{ [key: string]: string }>({});
  const [summarizingIds, setSummarizingIds] = useState<Set<string>>(new Set());
  const [optimizingIds, setOptimizingIds] = useState<Set<string>>(new Set());
  const [prioritizationReasons, setPrioritizationReasons] = useState<{ [taskId: string]: string }>({});
  const [dependencyAlert, setDependencyAlert] = useState<{taskId: string, missing: string[]} | null>(null);
  
  // Undo State
  const [undoAction, setUndoAction] = useState<UndoAction | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const handleAddProject = (project: ProjectSpec) => {
    setProjects(prev => [...prev, project]);
    setActiveSection(AppSection.DASHBOARD);
  };

  const handleToggleTask = (projectId: string, taskId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation(); 
    
    const project = projects.find(p => p.id === projectId);
    if (!project) return;

    const task = project.tasks.find(t => t.id === taskId);
    if (!task) return;

    // Logic: If marking as completed, check dependencies
    if (!task.completed && task.dependencies && task.dependencies.length > 0) {
      const unmetDependencies = task.dependencies.filter(depId => {
        const depTask = project.tasks.find(t => t.id === depId);
        return depTask && !depTask.completed;
      });

      if (unmetDependencies.length > 0) {
        const missingTitles = unmetDependencies.map(id => {
          return project.tasks.find(t => t.id === id)?.title || "Unknown Task";
        });
        setDependencyAlert({ taskId, missing: missingTitles });
        setTimeout(() => setDependencyAlert(null), 3000);
        return; // Block completion
      }
    }

    // Set Undo State if marking as completed
    if (!task.completed) {
      setUndoAction({
        projectId,
        taskId,
        originalStatus: false,
        taskTitle: task.title
      });
      
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = window.setTimeout(() => {
        setUndoAction(null);
      }, 5000);
    } else {
      // Clear undo if manually unmarking
      setUndoAction(null);
    }

    setProjects(prev => prev.map(p => {
      if (p.id !== projectId) return p;
      return {
        ...p,
        tasks: p.tasks.map(t => t.id === taskId ? { ...t, completed: !t.completed } : t)
      };
    }));
  };

  const handleUndo = () => {
    if (!undoAction) return;
    
    setProjects(prev => prev.map(p => {
      if (p.id !== undoAction.projectId) return p;
      return {
        ...p,
        tasks: p.tasks.map(t => t.id === undoAction.taskId ? { ...t, completed: undoAction.originalStatus } : t)
      };
    }));
    
    setUndoAction(null);
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
  };

  const handleSummarizeProject = async (project: ProjectSpec, e: React.MouseEvent) => {
    e.stopPropagation();
    if (summarizingIds.has(project.id)) return;
    
    setSummarizingIds(prev => new Set(prev).add(project.id));
    try {
      const summary = await geminiService.summarizeProjectProgress(project);
      setSummaries(prev => ({ ...prev, [project.id]: summary }));
    } catch (error) {
      console.error("Failed to generate summary", error);
    } finally {
      setSummarizingIds(prev => {
        const next = new Set(prev);
        next.delete(project.id);
        return next;
      });
    }
  };

  const handleReprioritize = async (project: ProjectSpec, e: React.MouseEvent) => {
    e.stopPropagation();
    if (optimizingIds.has(project.id)) return;
    
    setOptimizingIds(prev => new Set(prev).add(project.id));
    try {
      const reorderedList = await geminiService.reprioritizeTasks(project);
      
      if (reorderedList && reorderedList.length > 0) {
        const newReasons: { [taskId: string]: string } = {};
        const newTasksOrder: SubTask[] = [];
        
        reorderedList.forEach(item => {
          const task = project.tasks.find(t => t.id === item.taskId);
          if (task) {
            newTasksOrder.push(task);
            newReasons[item.taskId] = item.reason;
          }
        });

        // Ensure any tasks Gemini missed (if any) are still appended
        project.tasks.forEach(t => {
          if (!newTasksOrder.find(nt => nt.id === t.id)) {
            newTasksOrder.push(t);
          }
        });

        setProjects(prev => prev.map(p => p.id === project.id ? { ...p, tasks: newTasksOrder } : p));
        setPrioritizationReasons(prev => ({ ...prev, ...newReasons }));
      }
    } catch (error) {
      console.error("Failed to re-prioritize", error);
    } finally {
      setOptimizingIds(prev => {
        const next = new Set(prev);
        next.delete(project.id);
        return next;
      });
    }
  };

  const toggleOverlay = (taskId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveOverlayTaskId(prev => prev === taskId ? null : taskId);
  };

  const toggleProjectTaskFilter = (projectId: string) => {
    setShowCompletedTasks(prev => ({
      ...prev,
      [projectId]: !prev[projectId]
    }));
  };

  const filteredProjects = useMemo(() => {
    return projects.filter(project => {
      const completedCount = project.tasks.filter(t => t.completed).length;
      const totalCount = project.tasks.length;
      const progressPercent = totalCount > 0 ? (completedCount / totalCount) * 100 : 0;
      const isOverdue = project.dueDate && new Date(project.dueDate) < new Date() && progressPercent < 100;

      const matchesSearch = project.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                           project.objective.toLowerCase().includes(searchQuery.toLowerCase());
      
      let matchesStatus = true;
      if (statusFilter === 'active') matchesStatus = progressPercent < 100;
      else if (statusFilter === 'completed') matchesStatus = progressPercent === 100;
      else if (statusFilter === 'overdue') matchesStatus = !!isOverdue;

      let matchesDate = true;
      if (project.dueDate) {
        const dueDate = new Date(project.dueDate);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        
        if (dateFilter === 'today') {
          matchesDate = dueDate.toDateString() === today.toDateString();
        } else if (dateFilter === 'week') {
          const nextWeek = new Date();
          nextWeek.setDate(today.getDate() + 7);
          matchesDate = dueDate >= today && dueDate <= nextWeek;
        }
      } else if (dateFilter !== 'all') {
        matchesDate = false;
      }

      return matchesSearch && matchesStatus && matchesDate;
    });
  }, [projects, searchQuery, statusFilter, dateFilter]);

  const renderContent = () => {
    switch (activeSection) {
      case AppSection.DASHBOARD:
        return (
          <div className="space-y-8 pb-20">
            <Dashboard projects={projects} />
            
            <div className="mt-12 space-y-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <h3 className="text-2xl font-bold text-slate-100">Active Specs</h3>
                
                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative">
                    <svg className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                    <input 
                      type="text" 
                      placeholder="Search specs..." 
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all w-full md:w-64"
                    />
                  </div>
                  
                  <select 
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as any)}
                    className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all text-slate-300"
                  >
                    <option value="all">All Status</option>
                    <option value="active">In Progress</option>
                    <option value="completed">Completed</option>
                    <option value="overdue">Overdue</option>
                  </select>

                  <select 
                    value={dateFilter}
                    onChange={(e) => setDateFilter(e.target.value as any)}
                    className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all text-slate-300"
                  >
                    <option value="all">All Time</option>
                    <option value="today">Due Today</option>
                    <option value="week">Due This Week</option>
                  </select>
                </div>
              </div>

              {filteredProjects.length === 0 ? (
                <div className="bg-slate-900 border-2 border-dashed border-slate-800 rounded-3xl p-16 text-center">
                  <div className="bg-slate-800 w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6 text-slate-600">
                    <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
                    </svg>
                  </div>
                  <h4 className="text-xl font-bold text-slate-400">No specs match your filters.</h4>
                  <p className="text-slate-500 mt-2">Try adjusting your search or filters to see more results.</p>
                  <button 
                    onClick={() => {setSearchQuery(''); setStatusFilter('all'); setDateFilter('all');}}
                    className="mt-6 text-indigo-400 hover:text-indigo-300 text-sm font-semibold underline"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-8">
                  {filteredProjects.map(project => {
                    const completedCount = project.tasks.filter(t => t.completed).length;
                    const totalCount = project.tasks.length;
                    const progressPercent = totalCount > 0 ? (completedCount / totalCount) * 100 : 0;
                    const isOverdue = project.dueDate && new Date(project.dueDate) < new Date() && progressPercent < 100;
                    const showAllTasks = showCompletedTasks[project.id] ?? true;
                    const isSummarizing = summarizingIds.has(project.id);
                    const isOptimizing = optimizingIds.has(project.id);
                    const summary = summaries[project.id];
                    
                    const tasksToDisplay = showAllTasks 
                      ? project.tasks 
                      : project.tasks.filter(t => !t.completed);

                    // Determine the "Current Focus" task
                    const currentFocusTask = project.tasks.find(t => {
                      const hasUnmet = t.dependencies?.some(depId => !project.tasks.find(pt => pt.pt.id === depId)?.completed);
                      return !t.completed && !hasUnmet;
                    });

                    return (
                      <div key={project.id} className="bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-xl transition-all hover:border-slate-700">
                        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 mb-6">
                          <div className="flex-1">
                            <div className="flex flex-wrap items-center gap-3 mb-2">
                              <h4 className="text-2xl font-bold text-slate-100">{project.title}</h4>
                              <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${progressPercent === 100 ? 'bg-emerald-500/20 text-emerald-400' : 'bg-indigo-500/20 text-indigo-400'}`}>
                                {progressPercent === 100 ? 'Completed' : 'Evolution in Progress'}
                              </span>
                              {project.dueDate && (
                                <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider flex items-center space-x-1 ${isOverdue ? 'bg-rose-500/20 text-rose-400 animate-pulse' : 'bg-slate-700/50 text-slate-400'}`}>
                                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2-2v12a2 2 0 002 2z" />
                                  </svg>
                                  <span>Due: {project.dueDate}</span>
                                </span>
                              )}
                            </div>
                            <p className="text-slate-400 italic">"{project.objective}"</p>
                          </div>
                          
                          <div className="flex items-center space-x-3">
                            <button 
                              onClick={(e) => handleReprioritize(project, e)}
                              disabled={isOptimizing}
                              className={`flex items-center space-x-2 px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-widest transition-all ${
                                isOptimizing 
                                ? 'bg-indigo-900/50 text-indigo-400 cursor-wait' 
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                              }`}
                            >
                              {isOptimizing ? (
                                <>
                                  <svg className="animate-spin h-3 w-3 text-indigo-400" fill="none" viewBox="0 0 24 24">
                                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                  </svg>
                                  <span>Optimizing...</span>
                                </>
                              ) : (
                                <>
                                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
                                  </svg>
                                  <span>Optimize Flow</span>
                                </>
                              )}
                            </button>
                            <button 
                              onClick={(e) => handleSummarizeProject(project, e)}
                              disabled={isSummarizing}
                              className={`flex items-center space-x-2 px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-widest transition-all ${
                                isSummarizing 
                                ? 'bg-indigo-900/50 text-indigo-400 cursor-wait' 
                                : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-500/20 active:scale-95'
                              }`}
                            >
                              {isSummarizing ? (
                                <>
                                  <svg className="animate-spin h-3 w-3 text-indigo-400" fill="none" viewBox="0 0 24 24">
                                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                  </svg>
                                  <span>Briefing...</span>
                                </>
                              ) : (
                                <>
                                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
                                  </svg>
                                  <span>AI Briefing</span>
                                </>
                              )}
                            </button>
                            <div className="bg-slate-800/80 px-4 py-2 rounded-2xl border border-slate-700 flex flex-col items-center justify-center min-w-[80px]">
                              <span className="text-2xl font-bold text-indigo-400 leading-tight">{Math.round(progressPercent)}%</span>
                              <span className="text-[10px] text-slate-500 uppercase font-bold tracking-tighter">Progress</span>
                            </div>
                          </div>
                        </div>

                        {summary && (
                          <div className="mb-8 p-6 bg-indigo-500/5 border border-indigo-500/20 rounded-2xl animate-in fade-in slide-in-from-top-2 duration-500 relative overflow-hidden group">
                            <div className="absolute top-0 right-0 p-3 opacity-20">
                              <svg className="w-12 h-12 text-indigo-500" fill="currentColor" viewBox="0 0 24 24">
                                <path d="M14.017 21L14.017 18C14.017 16.8954 13.1216 16 12.017 16H9.01697C7.9124 16 7.01697 16.8954 7.01697 18V21H14.017ZM21 12C21 7.02944 16.9706 3 12 3C7.02944 3 3 7.02944 3 12C3 16.9706 7.02944 21 12 21C12.3392 21 12.6713 20.9813 12.9972 20.9452C12.3592 20.0768 12.017 19.0494 12.017 18C12.017 16.3431 13.3601 15 15.017 15H18.017C18.4258 15 18.8115 15.082 19.1633 15.2285C20.3235 14.4533 21 13.3089 21 12ZM15 9C15 10.1046 14.1046 11 13 11C11.8954 11 11 10.1046 11 9C11 7.89543 11.8954 7 13 7C14.1046 7 15 7.89543 15 9Z" />
                              </svg>
                            </div>
                            <div className="flex items-center space-x-2 mb-3">
                              <div className="w-1 h-1 rounded-full bg-indigo-400"></div>
                              <span className="text-[10px] font-bold text-indigo-400 uppercase tracking-widest">Strategic Intel</span>
                            </div>
                            <p className="text-sm text-slate-300 leading-relaxed relative z-10 italic">
                              "{summary}"
                            </p>
                          </div>
                        )}

                        <div className="relative w-full h-3 bg-slate-800 rounded-full mb-8 overflow-hidden border border-slate-700/50">
                          <div 
                            className="absolute top-0 left-0 h-full bg-gradient-to-r from-indigo-600 via-purple-500 to-emerald-400 transition-all duration-700 ease-out shadow-[0_0_15px_rgba(99,102,241,0.4)]"
                            style={{ width: `${progressPercent}%` }}
                          />
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                          <div className="space-y-4">
                            <div className="flex items-center justify-between">
                              <h5 className="text-sm font-bold uppercase text-slate-500 tracking-wider">Project Tasks</h5>
                              <div className="flex items-center space-x-3">
                                <button 
                                  onClick={() => toggleProjectTaskFilter(project.id)}
                                  className="text-[10px] uppercase font-bold tracking-widest text-indigo-400 hover:text-indigo-300 transition-colors"
                                >
                                  {showAllTasks ? 'Hide Completed' : 'Show All'}
                                </button>
                                <span className="text-xs text-slate-500 mono">{completedCount}/{totalCount} tasks</span>
                              </div>
                            </div>
                            <div className="space-y-3">
                              {tasksToDisplay.map(task => {
                                const isOverlayActive = activeOverlayTaskId === task.id;
                                const prerequisites = project.tasks.filter(t => task.dependencies?.includes(t.id));
                                const blocking = project.tasks.filter(t => t.dependencies?.includes(task.id));
                                const hasUnmetDeps = prerequisites.some(t => !t.completed);
                                const isAlerting = dependencyAlert?.taskId === task.id;
                                const isCurrentFocus = currentFocusTask?.id === task.id;
                                const aiReason = prioritizationReasons[task.id];

                                // Status logic
                                let statusColor = "bg-slate-700";
                                let statusLabel = "Pending";
                                let StatusIcon = () => <div className="w-2 h-2 rounded-full bg-slate-600"></div>;

                                if (task.completed) {
                                  statusColor = "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.4)]";
                                  statusLabel = "Completed";
                                  StatusIcon = () => (
                                    <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={4} d="M5 13l4 4L19 7" />
                                    </svg>
                                  );
                                } else if (hasUnmetDeps) {
                                  statusColor = "bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.4)]";
                                  statusLabel = "Blocked";
                                  StatusIcon = () => (
                                    <svg className="w-2.5 h-2.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                                    </svg>
                                  );
                                } else if (isCurrentFocus) {
                                  statusColor = "bg-indigo-500 shadow-[0_0_12px_rgba(99,102,241,0.6)] animate-pulse";
                                  statusLabel = "In Progress";
                                  StatusIcon = () => (
                                    <svg className="w-3 h-3 text-white animate-spin-slow" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                                    </svg>
                                  );
                                } else {
                                  statusColor = "bg-indigo-500/40 border border-indigo-500/20";
                                  statusLabel = "Ready";
                                  StatusIcon = () => <div className="w-1.5 h-1.5 rounded-full bg-indigo-400"></div>;
                                }

                                return (
                                  <div 
                                    key={task.id} 
                                    onClick={(e) => toggleOverlay(task.id, e)}
                                    className={`group relative overflow-hidden flex flex-col p-4 rounded-2xl border cursor-pointer transition-all duration-300 ${
                                      task.completed 
                                      ? 'bg-emerald-500/5 border-emerald-500/10' 
                                      : hasUnmetDeps 
                                      ? 'bg-slate-900 border-slate-800/50 opacity-60 border-dashed' 
                                      : isCurrentFocus
                                      ? 'bg-indigo-600/10 border-indigo-500/30 shadow-lg shadow-indigo-500/5'
                                      : 'bg-slate-800/50 border-slate-700/50 hover:border-slate-500 hover:shadow-lg hover:shadow-indigo-500/5'
                                    } ${isAlerting ? 'ring-2 ring-rose-500 animate-shake' : ''}`}
                                  >
                                    <div className="flex items-center transition-opacity duration-300 group-hover:opacity-40">
                                      <div 
                                        onClick={(e) => handleToggleTask(project.id, task.id, e)}
                                        className={`w-6 h-6 rounded-lg flex items-center justify-center mr-4 transition-all hover:scale-110 z-10 ${
                                        task.completed 
                                        ? 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.3)]' 
                                        : hasUnmetDeps 
                                        ? 'border-2 border-slate-700 bg-slate-800/50 cursor-not-allowed'
                                        : isCurrentFocus
                                        ? 'border-2 border-indigo-400 bg-indigo-500/20 shadow-[0_0_10px_rgba(99,102,241,0.3)]'
                                        : 'border-2 border-slate-600 bg-slate-700/50 hover:border-indigo-400'
                                      }`}>
                                        {task.completed ? (
                                          <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                          </svg>
                                        ) : hasUnmetDeps ? (
                                          <svg className="w-3 h-3 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                                          </svg>
                                        ) : isCurrentFocus ? (
                                           <div className="w-2 h-2 bg-indigo-400 rounded-full animate-ping"></div>
                                        ) : null}
                                      </div>
                                      <div className="flex-1 flex items-center justify-between">
                                        <div className="flex items-center space-x-3 overflow-hidden">
                                          {/* Task Status Indicator Dot / Icon */}
                                          <div 
                                            className={`w-5 h-5 rounded-full shrink-0 flex items-center justify-center ${statusColor}`} 
                                            title={`Status: ${statusLabel}`}
                                          >
                                            <StatusIcon />
                                          </div>
                                          <div className={`font-semibold truncate transition-colors ${task.completed ? 'text-slate-500 line-through' : 'text-slate-200'}`}>
                                            {task.title}
                                            {isCurrentFocus && !task.completed && (
                                              <span className="ml-2 text-[9px] font-bold text-indigo-400 uppercase tracking-widest bg-indigo-500/10 px-1.5 py-0.5 rounded border border-indigo-500/20">Active</span>
                                            )}
                                          </div>
                                        </div>
                                        <div className="flex items-center space-x-2">
                                          {(prerequisites.length > 0 || blocking.length > 0) && (
                                            <div className="text-[9px] font-bold text-slate-600 uppercase tracking-tighter flex items-center bg-slate-800/80 px-1.5 py-0.5 rounded border border-slate-700">
                                              <svg className="w-3 h-3 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.826a4 4 0 015.656 0l4 4a4 4 0 01-5.656 5.656l-1.1-1.1" />
                                              </svg>
                                              {prerequisites.length + blocking.length}
                                            </div>
                                          )}
                                          <svg 
                                            className="w-4 h-4 text-slate-600 group-hover:text-indigo-400 transition-colors"
                                            fill="none" stroke="currentColor" viewBox="0 0 24 24"
                                          >
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                                          </svg>
                                        </div>
                                      </div>
                                    </div>
                                    
                                    <div className={`absolute inset-0 bg-slate-900/98 backdrop-blur-xl flex flex-col justify-between p-5 transition-all duration-500 transform border border-indigo-500/20 rounded-2xl ${
                                      (isOverlayActive || false) ? 'translate-y-0 opacity-100 scale-100' : 'translate-y-full opacity-0 scale-95 group-hover:translate-y-0 group-hover:opacity-100 group-hover:scale-100'
                                    }`}>
                                      <div className="space-y-4">
                                        <div className="flex items-start justify-between">
                                          <div>
                                            <span className="text-[10px] font-bold text-indigo-400 uppercase tracking-[0.2em] block mb-1">
                                              {isAlerting ? 'Dependency Lock' : isCurrentFocus ? 'Strategic Objective' : 'Task Blueprint'}
                                            </span>
                                            <h5 className="font-bold text-slate-100 leading-tight">{task.title}</h5>
                                          </div>
                                          {task.estimatedTime && !isAlerting && (
                                            <span className="text-[10px] px-2 py-1 bg-indigo-500/10 text-indigo-400 rounded-lg border border-indigo-500/20 mono font-bold">
                                              {task.estimatedTime}
                                            </span>
                                          )}
                                        </div>

                                        {!isAlerting && (
                                          <div className="space-y-2">
                                            <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed opacity-80">
                                              {task.description}
                                            </p>
                                            {aiReason && (
                                              <div className="bg-indigo-500/10 p-2 rounded-lg border border-indigo-500/20">
                                                <span className="text-[8px] font-bold text-indigo-400 uppercase tracking-widest block mb-0.5">AI Re-prioritization Reason</span>
                                                <p className="text-[10px] text-indigo-300 italic">{aiReason}</p>
                                              </div>
                                            )}
                                          </div>
                                        )}

                                        <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-800">
                                          <div className="space-y-2">
                                            <span className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block">Prerequisites</span>
                                            <div className="flex flex-col space-y-1">
                                              {prerequisites.length > 0 ? prerequisites.map(p => (
                                                <div key={p.id} className="flex items-center space-x-1.5 min-w-0">
                                                  <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${p.completed ? 'bg-emerald-500' : 'bg-rose-500 animate-pulse'}`}></div>
                                                  <span className={`text-[10px] truncate ${p.completed ? 'text-slate-500 line-through' : 'text-slate-300 font-medium'}`}>{p.title}</span>
                                                </div>
                                              )) : <span className="text-[10px] text-slate-600 italic">None (Root Task)</span>}
                                            </div>
                                          </div>
                                          <div className="space-y-2">
                                            <span className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block">Sequential Unlocks</span>
                                            <div className="flex flex-col space-y-1">
                                              {blocking.length > 0 ? blocking.map(b => (
                                                <div key={b.id} className="flex items-center space-x-1.5 min-w-0">
                                                  <div className="w-1.5 h-1.5 rounded-full shrink-0 bg-indigo-500/40"></div>
                                                  <span className="text-[10px] truncate text-slate-400">{b.title}</span>
                                                </div>
                                              )) : <span className="text-[10px] text-slate-600 italic">None (Terminal Task)</span>}
                                            </div>
                                          </div>
                                        </div>

                                        {isAlerting && (
                                          <div className="text-[10px] text-rose-400 font-bold bg-rose-500/5 p-2 rounded-lg border border-rose-500/20 animate-pulse">
                                            <svg className="w-3 h-3 inline mr-1 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                                            </svg>
                                            UNMET DEPENDENCIES DETECTED
                                          </div>
                                        )}
                                      </div>
                                      
                                      <div className="flex items-center justify-between opacity-40">
                                        <div className="flex -space-x-1">
                                          {[1,2,3].map(i => <div key={i} className="w-4 h-1 bg-indigo-500/50 rounded-full"></div>)}
                                        </div>
                                        <span className="text-[8px] text-slate-600 font-bold uppercase tracking-widest">Tap to dismiss</span>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                              {tasksToDisplay.length === 0 && !showAllTasks && (
                                <div className="text-center py-8 text-slate-500 italic text-sm border-2 border-dashed border-slate-800 rounded-2xl">
                                  All tasks are completed! ✨
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="space-y-4">
                            <h5 className="text-sm font-bold uppercase text-slate-500 tracking-wider">Specs & Insights</h5>
                            <div className="bg-slate-800/30 rounded-2xl p-6 border border-slate-700/50 h-full max-h-[400px] overflow-hidden flex flex-col">
                              <div className="prose prose-invert prose-sm max-w-none flex-1 overflow-y-auto pr-2 custom-scrollbar">
                                <pre className="whitespace-pre-wrap font-sans text-slate-300 text-sm leading-relaxed">
                                  {project.specs}
                                </pre>
                              </div>
                              {project.visualUrl && (
                                <div className="mt-4 rounded-xl overflow-hidden border border-slate-700 shrink-0 group">
                                  <img src={project.visualUrl} alt="Visual" className="w-full h-24 object-cover grayscale group-hover:grayscale-0 transition-all duration-700 cursor-help transform group-hover:scale-105" />
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            
            {/* Undo Action Toast */}
            {undoAction && (
              <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50 animate-in slide-in-from-bottom-8 fade-in duration-300">
                <div className="bg-slate-900/90 backdrop-blur-md border border-slate-700 px-6 py-4 rounded-2xl shadow-2xl flex items-center space-x-6">
                  <div className="flex items-center space-x-3">
                    <div className="bg-emerald-500 p-1 rounded-full">
                      <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={4} d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                    <span className="text-sm font-medium text-slate-200">
                      Task <span className="text-indigo-400 font-bold">"{undoAction.taskTitle}"</span> completed
                    </span>
                  </div>
                  <button 
                    onClick={handleUndo}
                    className="bg-slate-800 hover:bg-slate-700 text-indigo-400 px-4 py-1.5 rounded-lg text-xs font-bold uppercase tracking-widest border border-slate-700 transition-all active:scale-95"
                  >
                    Undo
                  </button>
                  <button 
                    onClick={() => setUndoAction(null)}
                    className="text-slate-500 hover:text-slate-300 transition-colors"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      case AppSection.EDITOR:
        return <SpecEditor onAddProject={handleAddProject} />;
      case AppSection.VOICE_COMMAND:
        return <LiveCommander />;
      case AppSection.INSIGHTS:
        return (
          <div className="bg-slate-900 rounded-3xl p-12 text-center border border-slate-800">
            <h2 className="text-3xl font-bold mb-4">Evolutionary Insights</h2>
            <p className="text-slate-400 max-w-lg mx-auto">
              AI-driven productivity analytics. This module is currently processing historical patterns to optimize your next sprint.
            </p>
            <div className="mt-12 flex justify-center space-x-4">
              {[1, 2, 3, 4].map(i => (
                <div key={i} className="w-16 h-32 bg-slate-800 rounded-t-xl animate-pulse" style={{ animationDelay: `${i * 200}ms`, height: `${40 + i * 20}px` }}></div>
              ))}
            </div>
          </div>
        );
    }
  };

  return (
    <div className="min-h-screen bg-[#0f172a] text-slate-100 flex">
      <style>{`
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          25% { transform: translateX(-4px); }
          75% { transform: translateX(4px); }
        }
        .animate-shake {
          animation: shake 0.2s ease-in-out 0s 2;
        }
        .custom-scrollbar::-webkit-scrollbar {
          width: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: #334155;
          border-radius: 10px;
        }
        @keyframes spin-slow {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        .animate-spin-slow {
          animation: spin-slow 3s linear infinite;
        }
      `}</style>
      <Sidebar activeSection={activeSection} setSection={setActiveSection} />
      
      <main className="ml-64 flex-1 p-8 min-h-screen">
        <div className="max-w-6xl mx-auto">
          {renderContent()}
        </div>
      </main>
    </div>
  );
};

export default App;
