import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, type Relation } from "typeorm";
import { Service } from "./service.entity";

@Entity({ name: "deployments" })
export class Deployment {
  @PrimaryGeneratedColumn()
  id!: number;

  // A database name that differs from the property name, so tests prove the property → column mapping.
  @Column({ name: "commit_sha", type: "varchar", length: 40 })
  commitSha!: string;

  @Column({ name: "service_id", type: "int" })
  serviceId!: number;

  @ManyToOne(() => Service, (service) => service.deployments)
  @JoinColumn({ name: "service_id" })
  service!: Relation<Service>;
}
