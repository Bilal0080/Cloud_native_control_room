
import React from 'react';
import { ProjectSpec } from '../types';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';

interface DashboardProps {
  projects: ProjectSpec[];
}

const Dashboard: React.FC<DashboardProps> = ({ projects }) => {
  const chartData = projects.map(p => ({
    name: p.title.substring(0, 10) + '...',
    completed: p.tasks.filter(t => t.completed).length,
    total: p.tasks.length
  }));

  const COLORS = ['#6366f1', '#8b5cf6', '#ec4899', '#f43f5e', '#f97316'];

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <header>
        <h2 className="text-3xl font-bold text-slate-100">Cloud Native Control Room</h2>
        <p className="text-slate-400 mt-1">Real-time evolution of your hackathon tasks.</p>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-slate-800/50 border border-slate-700/50 rounded-2xl p-6 shadow-xl shadow-blue-500/5 transition-all hover:scale-[1.02]">
          <span className="text-slate-400 text-sm font-medium uppercase tracking-wider">Active Specs</span>
          <div className="text-4xl font-bold mt-2 text-blue-400">{projects.length}</div>
        </div>
        <div className="bg-slate-800/50 border border-slate-700/50 rounded-2xl p-6 shadow-xl shadow-indigo-500/5 transition-all hover:scale-[1.02]">
          <span className="text-slate-400 text-sm font-medium uppercase tracking-wider">Tasks Executed</span>
          <div className="text-4xl font-bold mt-2 text-indigo-400">
            {projects.reduce((acc, p) => acc + p.tasks.filter(t => t.completed).length, 0)}
          </div>
        </div>
        <div className="bg-slate-800/50 border border-slate-700/50 rounded-2xl p-6 shadow-xl shadow-emerald-500/5 transition-all hover:scale-[1.02]">
          <span className="text-slate-400 text-sm font-medium uppercase tracking-wider">Completion Rate</span>
          <div className="text-4xl font-bold mt-2 text-emerald-400">
            {projects.length ? Math.round((projects.reduce((acc, p) => acc + p.tasks.filter(t => t.completed).length, 0) / projects.reduce((acc, p) => acc + p.tasks.length, 0)) * 100) : 0}%
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl">
          <h3 className="text-lg font-semibold mb-6 flex items-center">
            <svg className="w-5 h-5 mr-2 text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
            </svg>
            Spec Progression
          </h3>
          <div className="h-64 w-full">
            {projects.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-600">
                 <div className="w-16 h-1 bg-slate-800 rounded mb-2"></div>
                 <span className="text-xs uppercase tracking-widest font-bold">Awaiting Data</span>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <XAxis dataKey="name" stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} />
                  <YAxis hide />
                  <Tooltip 
                    cursor={{ fill: '#1e293b', opacity: 0.4 }}
                    contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: '12px', boxShadow: '0 10px 25px -5px rgba(0,0,0,0.3)' }}
                    itemStyle={{ color: '#818cf8', fontWeight: 'bold' }}
                    labelStyle={{ color: '#94a3b8', marginBottom: '4px' }}
                  />
                  <Bar dataKey="completed" radius={[4, 4, 0, 0]} barSize={40}>
                    {chartData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 overflow-hidden shadow-2xl">
          <h3 className="text-lg font-semibold mb-6 flex items-center">
            <svg className="w-5 h-5 mr-2 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
            Recent Spec Evolution
          </h3>
          <div className="space-y-4 max-h-[250px] overflow-y-auto pr-2 custom-scrollbar">
            {projects.length === 0 ? (
              <div className="py-12 text-center text-slate-600 text-sm italic">
                No active projects found. Head to the Spec Editor to start your engine.
              </div>
            ) : projects.slice().reverse().map(project => {
              // Find the next available task for this project to show in the focus view
              const nextTask = project.tasks.find(t => {
                const hasUnmet = t.dependencies?.some(depId => !project.tasks.find(pt => pt.id === depId)?.completed);
                return !t.completed && !hasUnmet;
              });

              return (
                <div key={project.id} className="group flex flex-col p-4 bg-slate-800/30 rounded-xl border border-slate-700/30 hover:border-indigo-500/30 transition-all">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex-1 min-w-0 mr-4">
                      <h4 className="font-bold text-slate-200 truncate group-hover:text-indigo-300 transition-colors">{project.title}</h4>
                      <div className="flex items-center space-x-3 mt-1">
                        <span className="text-[9px] text-slate-500 font-bold uppercase tracking-widest">{new Date(project.createdAt).toLocaleDateString()}</span>
                        {project.dueDate && (
                          <span className="text-[9px] text-indigo-400 font-bold flex items-center bg-indigo-500/10 px-1.5 py-0.5 rounded">
                            <svg className="w-2 h-2 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={4} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                            </svg>
                            {project.dueDate}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[9px] font-bold text-indigo-400 uppercase tracking-widest">{project.status}</div>
                      <div className="w-16 h-1.5 bg-slate-700 rounded-full mt-2 overflow-hidden border border-slate-800">
                        <div 
                          className="h-full bg-gradient-to-r from-indigo-500 to-emerald-400" 
                          style={{ width: `${(project.tasks.filter(t => t.completed).length / project.tasks.length) * 100}%` }}
                        ></div>
                      </div>
                    </div>
                  </div>
                  
                  {/* Focus Task Preview */}
                  {nextTask && (
                    <div className="flex items-center space-x-2 bg-slate-900/50 p-2 rounded-lg border border-slate-800/50">
                      <div className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse shadow-[0_0_8px_rgba(99,102,241,0.6)]"></div>
                      <span className="text-[10px] text-slate-400 font-medium truncate flex-1">Next: {nextTask.title}</span>
                      <div className="text-[8px] font-bold text-slate-600 uppercase tracking-tighter">In Progress</div>
                    </div>
                  )}
                  {project.tasks.every(t => t.completed) && (
                    <div className="flex items-center space-x-2 bg-emerald-500/5 p-2 rounded-lg border border-emerald-500/10">
                      <svg className="w-3 h-3 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <span className="text-[10px] text-emerald-500/80 font-bold uppercase tracking-widest">Spec Finalized</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
