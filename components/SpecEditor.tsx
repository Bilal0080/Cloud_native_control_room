
import React, { useState } from 'react';
import { ProjectSpec, SubTask } from '../types';
import { geminiService } from '../services/geminiService';

interface SpecEditorProps {
  onAddProject: (p: ProjectSpec) => void;
}

const SpecEditor: React.FC<SpecEditorProps> = ({ onAddProject }) => {
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [manualDueDate, setManualDueDate] = useState<string>('');

  const handleGenerate = async () => {
    if (!prompt.trim()) return;
    setLoading(true);
    try {
      const spec = await geminiService.generateSpec(prompt);
      const imageUrl = await geminiService.generateMilestoneImage(spec.title || 'Project Milestone');
      setResult({ ...spec, visualUrl: imageUrl || undefined });
      if (spec.dueDate) {
        setManualDueDate(spec.dueDate);
      }
    } catch (e) {
      alert("Error generating spec. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleCommit = () => {
    if (!result) return;
    
    // First, generate IDs for all tasks
    const taskMapping = (result.tasks || []).map((t: any) => ({
      ...t,
      id: Math.random().toString(36).substr(2, 9),
      completed: false
    }));

    // Second, link dependencies by mapping dependencyTitles to the new IDs
    const tasksWithDependencies: SubTask[] = taskMapping.map((task: any) => {
      const dependencyIds = (task.dependencyTitles || [])
        .map((title: string) => {
          const depTask = taskMapping.find((t: any) => t.title.toLowerCase() === title.toLowerCase());
          return depTask ? depTask.id : null;
        })
        .filter((id: string | null) => id !== null) as string[];

      return {
        id: task.id,
        title: task.title,
        description: task.description,
        completed: task.completed,
        estimatedTime: task.estimatedTime,
        dependencies: dependencyIds.length > 0 ? dependencyIds : undefined
      };
    });

    const project: ProjectSpec = {
      id: Math.random().toString(36).substr(2, 9),
      title: result.title || 'Untitled Project',
      objective: result.objective || '',
      specs: result.specs || '',
      dueDate: manualDueDate || result.dueDate,
      tasks: tasksWithDependencies,
      status: 'active',
      visualUrl: result.visualUrl,
      createdAt: Date.now()
    };
    onAddProject(project);
    setResult(null);
    setPrompt('');
    setManualDueDate('');
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-in zoom-in-95 duration-300">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl">
        <h2 className="text-2xl font-bold mb-2">Spec-Driven Engine</h2>
        <p className="text-slate-400 mb-8">Describe your project goal, and let Gemini decompose it into a technical specification with smart task dependencies.</p>
        
        <div className="space-y-4">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g., Build a decentralized voting app on Ethereum with a React frontend..."
            className="w-full h-32 bg-slate-800/50 border border-slate-700 rounded-2xl p-4 text-slate-200 focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all outline-none resize-none"
          />
          <button
            onClick={handleGenerate}
            disabled={loading}
            className={`w-full py-4 rounded-2xl font-bold flex items-center justify-center space-x-2 transition-all ${
              loading ? 'bg-slate-700 cursor-not-allowed' : 'bg-indigo-600 hover:bg-indigo-500'
            }`}
          >
            {loading ? (
              <>
                <svg className="animate-spin h-5 w-5 mr-3 text-white" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                <span>Decomposing Specification...</span>
              </>
            ) : (
              <>
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
                <span>Generate Spec</span>
              </>
            )}
          </button>
        </div>
      </div>

      {result && (
        <div className="bg-slate-900 border border-indigo-500/30 rounded-3xl p-8 shadow-2xl space-y-8 animate-in slide-in-from-top-4 duration-500">
          <div className="flex flex-col md:flex-row justify-between items-start gap-4">
            <div className="flex-1">
              <h3 className="text-3xl font-bold text-indigo-400">{result.title}</h3>
              <p className="text-slate-400 mt-2 italic">"{result.objective}"</p>
            </div>
            <div className="flex flex-col items-end gap-3 w-full md:w-auto">
              <div className="flex flex-col w-full">
                <label className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1 ml-1">Set Target Deadline</label>
                <input 
                  type="date" 
                  value={manualDueDate}
                  onChange={(e) => setManualDueDate(e.target.value)}
                  className="bg-slate-800 border border-slate-700 rounded-xl px-4 py-2 text-slate-200 outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                />
              </div>
              <button 
                onClick={handleCommit}
                className="bg-emerald-600 hover:bg-emerald-500 px-6 py-3 rounded-xl font-bold transition-all w-full"
              >
                Commit to Dashboard
              </button>
            </div>
          </div>

          {result.visualUrl && (
            <div className="rounded-2xl overflow-hidden border border-slate-700">
              <img src={result.visualUrl} alt="Project Milestone" className="w-full h-48 object-cover opacity-80" />
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="space-y-4">
              <h4 className="text-lg font-semibold flex items-center space-x-2">
                <svg className="w-5 h-5 text-indigo-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <span>Technical Specification</span>
              </h4>
              <div className="bg-slate-800/50 p-6 rounded-2xl border border-slate-700/50 text-slate-300 whitespace-pre-wrap leading-relaxed max-h-64 overflow-y-auto mono text-sm">
                {result.specs}
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="text-lg font-semibold flex items-center space-x-2">
                <svg className="w-5 h-5 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 002-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                </svg>
                <span>Task Breakdown & Chain</span>
              </h4>
              <div className="space-y-3">
                {result.tasks?.map((task: any, i: number) => (
                  <div key={i} className="bg-slate-800/50 p-4 rounded-xl border border-slate-700/50 group relative">
                    <div className="font-semibold text-slate-200">{task.title}</div>
                    <div className="text-xs text-slate-500 mt-1">{task.description}</div>
                    {task.dependencyTitles && task.dependencyTitles.length > 0 && (
                      <div className="mt-2 flex items-center space-x-1.5 overflow-x-auto pb-1">
                        <svg className="w-3 h-3 text-indigo-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.826a4 4 0 015.656 0l4 4a4 4 0 01-5.656 5.656l-1.1-1.1" />
                        </svg>
                        {task.dependencyTitles.map((dep: string, idx: number) => (
                          <span key={idx} className="text-[9px] bg-indigo-500/20 text-indigo-400 px-1.5 py-0.5 rounded border border-indigo-500/20 whitespace-nowrap">
                            {dep}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SpecEditor;
