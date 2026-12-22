import React, {ReactElement} from "react";
import {Card} from "@/components/ui/card";
import {ProjectData, projectsData} from "@/app/_components/projectsData";
import * as fs from "node:fs";
import ExpandableContent from "@/app/_components/ExpandableContent";
import Markdown from "@/app/_components/Markdown";
import {Button} from "@/components/ui/button";
import {GitHubIcon} from "@/app/_components/GitHubIcon";
import {ExternalLink} from "lucide-react";
import {PopoutCard} from "@/app/_components/PopoutCard";
import LiveIcon from "@/app/_components/LiveIcon";

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
    month: "short",
    year: "numeric",
});

const GitHubButton = ({link}: { link: string }) => {
    return (
        <Button asChild className={"bg-[#181717] hover:bg-[#24292e] cursor-pointer"}>
            <a href={link} target={"_blank"} rel={"noopener noreferrer"}>
                <GitHubIcon/>
                Repo
                <ExternalLink className={"ml-2"}/>
            </a>
        </Button>
    )
}

const LiveDeploymentButton = ({link}: { link: string }) => {
    return (
        <Button asChild className={"bg-[#16a34a] hover:bg-[#15803d] cursor-pointer text-white"}>
            <a href={link} target={"_blank"} rel={"noopener noreferrer"}>
                <LiveIcon fill={"white"}/>
                Live
                <ExternalLink className={"ml-2"}/>
            </a>
        </Button>
    )
}

const Project = ({project}: { project: ProjectData }) => {
    const markdown = fs.readFileSync(project.descriptionFile, "utf8");
    const buttons: ReactElement[] = []

    if (project.githubLink) {
        buttons.push(<GitHubButton link={project.githubLink} key="github"/>)
    }

    if (project.liveDeploymentLink) {
        buttons.push(<LiveDeploymentButton link={project.liveDeploymentLink} key={"live"}/>)
    }

    const dateString = dateFormatter.format(project.dateDeveloped);

    return (
        <Card className={"lg:w-[31%] md:w-[45%] sm:w-full w-full flex flex-col gap-y-2"} key={project.descriptionFile}>
            <PopoutCard imageUrl={project.image}/>
            <div className={"text-sm text-gray-500 px-6 italic"}>
                {dateString}
            </div>
            <ExpandableContent>
                <Markdown header1ClassName={"!-mt-1"} paragraph1ClassName={"mb-4"}>
                    {markdown}
                </Markdown>
            </ExpandableContent>
            <div className={"px-6 flex flex-wrap gap-2"}>
                {buttons}
            </div>
        </Card>
    );
};

export const Projects = () => {
    return (
        <div className={"flex gap-x-4 gap-y-4 w-[75%] mx-auto flex-wrap items-start"}>
            {
                projectsData.map((data) => (
                    <Project project={data} key={data.descriptionFile}/>
                ))
            }
        </div>
    );
};
