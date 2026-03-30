import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";

export function CommunitySection() {
  const communityProjects = [
    {
      id: 1,
      title: "Customer Bonus Field",
      description: "Add a bonus percentage field to the Customer table with validation.",
      tags: ["Table Extension", "Validation"],
    },
    {
      id: 2,
      title: "Sales Order Approval",
      description: "Create an approval workflow for sales orders above $10,000.",
      tags: ["Workflow", "Permissions"],
    },
    {
      id: 3,
      title: "Inventory Dashboard",
      description: "Build a dashboard showing real-time inventory levels and alerts.",
      tags: ["Report", "Dashboard"],
    },
    {
      id: 4,
      title: "Vendor Rating System",
      description: "Implement a vendor rating system based on delivery performance.",
      tags: ["Rating", "Analytics"],
    },
  ];

  return (
    <section className="px-4 py-20">
      <div className="max-w-6xl mx-auto">
        <h2 className="text-3xl md:text-4xl font-bold text-center mb-12 text-white">
          From the Community
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {communityProjects.map((project) => (
            <Card
              key={project.id}
              className="hover:shadow-lg transition-shadow cursor-pointer border-2 border-slate-700 bg-slate-800"
            >
              <CardHeader>
                <CardTitle className="text-lg text-white">{project.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-gray-300 mb-4">
                  {project.description}
                </p>
                <div className="flex flex-wrap gap-2">
                  {project.tags.map((tag) => (
                    <Badge
                      key={tag}
                      className="bg-slate-900 text-cyan-400 border border-cyan-400/30 hover:bg-slate-700"
                    >
                      {tag}
                    </Badge>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
}
