import {
  Column,
  DeleteDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
} from "typeorm";
import { Deployment } from "./deployment.entity";
import { Environment } from "./environment.entity";

@Entity({ name: "services" })
export class Service {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: "varchar", length: 100 })
  name!: string;

  @Column({ type: "int" })
  port!: number;

  @Column({ name: "environment_id", type: "int" })
  environmentId!: number;

  @ManyToOne(() => Environment, (environment) => environment.services)
  @JoinColumn({ name: "environment_id" })
  environment!: Relation<Environment>;

  @OneToMany(() => Deployment, (deployment) => deployment.service)
  deployments!: Relation<Deployment[]>;

  @DeleteDateColumn({ name: "deleted_at", type: "timestamptz", nullable: true })
  deletedAt!: Date | null;
}
